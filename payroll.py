from __future__ import annotations

from datetime import date, datetime, time as datetime_time, timedelta, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from fleet_management import FleetManagementError
from manifest_ocr import canonical_warehouse_code

SHORT_ROUTES = {
    frozenset(("DAV2", "PLAS")),
    frozenset(("DAV1", "DAV2")),
    frozenset(("DAV1", "PLAS")),
}
LONG_ROUTES = {
    frozenset(("GENSAN", "DAV2")),
    frozenset(("GENSAN", "PLAS")),
    frozenset(("GENSAN", "DAV1")),
}
REFERENCE_ONLY_NOT_PAYABLE = "REFERENCE ONLY – NOT PAYABLE"


def _normalized_driver_name(value: Any) -> str:
    return " ".join(str(value or "").split()).casefold()


def trip_rate(
    origin: str | None,
    destination: str | None,
    allowances: dict[str, Decimal] | None = None,
) -> Decimal | None:
    origin_code = canonical_warehouse_code(origin)
    destination_code = canonical_warehouse_code(destination)
    if not origin_code or not destination_code:
        return None
    route = frozenset((origin_code, destination_code))
    if route in SHORT_ROUTES:
        return (allowances or {}).get("short", Decimal("200.00"))
    if route in LONG_ROUTES:
        return (allowances or {}).get("long", Decimal("900.00"))
    return None


def trip_classification(origin: str | None, destination: str | None) -> str | None:
    origin_code = canonical_warehouse_code(origin)
    destination_code = canonical_warehouse_code(destination)
    if not origin_code or not destination_code:
        return None
    route = frozenset((origin_code, destination_code))
    if route in SHORT_ROUTES:
        return "short"
    if route in LONG_ROUTES:
        return "long"
    return None


def trip_allowance(
    pallet_capacity: Any,
    classification: str | None,
    allowances: dict[tuple[int, str], Decimal],
) -> Decimal | None:
    try:
        capacity = int(pallet_capacity)
    except (TypeError, ValueError):
        return None
    if classification not in {"short", "long"}:
        return None
    return allowances.get((capacity, classification))


def trip_pay_rate(
    trip: dict[str, Any],
    allowances: dict[tuple[int, str], Decimal],
) -> Decimal | None:
    override = trip.get("driver_allowance")
    if override is not None:
        try:
            rate = Decimal(str(override))
        except (InvalidOperation, ValueError) as exc:
            raise ValueError("Trip driver allowance must be a valid amount") from exc
        if not rate.is_finite() or rate < 0:
            raise ValueError("Trip driver allowance must be a finite non-negative amount")
        return rate
    return trip_allowance(
        trip.get("pallet_capacity"),
        trip.get("trip_classification"),
        allowances,
    )


def period_date(value: Any, field: str) -> date:
    if not isinstance(value, str):
        raise ValueError(f"{field} must be a valid date")
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError(f"{field} must be a valid date") from exc


def calculate_driver_payroll(
    trips: list[dict[str, Any]],
    advances: list[dict[str, Any]],
    overdraft_balance: Any,
    settle_overdraft: bool = False,
) -> dict[str, Decimal]:
    gross = sum(
        (Decimal(str(trip["rate"])) for trip in trips), Decimal("0.00")
    )
    cash_advances = sum(
        (Decimal(str(advance["amount"])) for advance in advances), Decimal("0.00")
    )
    before_overdraft = gross - cash_advances
    balance = Decimal(str(overdraft_balance or "0"))
    overdraft_deduction = (
        min(max(before_overdraft, Decimal("0")), balance)
        if settle_overdraft else Decimal("0.00")
    )
    return {
        "gross_pay": gross,
        "cash_advances": cash_advances,
        "net_before_overdraft": before_overdraft,
        "overdraft_balance": balance,
        "overdraft_deduction": overdraft_deduction,
        "final_net_pay": max(before_overdraft - overdraft_deduction, Decimal("0")),
        "remaining_amount_due": max(-before_overdraft, Decimal("0")),
        "remaining_overdraft": balance - overdraft_deduction,
    }


class PayrollService:
    def __init__(self, manager: Any):
        self.manager = manager
        self.client = manager.client
        self.execute = manager._execute

    def _rows(
        self,
        table: str,
        filters: dict[str, Any] | None = None,
        date_range: tuple[str, str, str] | None = None,
    ) -> list[dict[str, Any]]:
        page_size = 1000
        offset = 0
        result: list[dict[str, Any]] = []
        while True:
            query = self.client.table(table).select("*")
            for field, value in (filters or {}).items():
                query = query.eq(field, value)
            if date_range:
                field, start_date, end_date = date_range
                query = query.gte(field, start_date).lte(field, end_date)
            response = self.execute(
                query.order("id").range(offset, offset + page_size - 1)
            )
            page = response.data or []
            result.extend(dict(row) for row in page)
            if len(page) < page_size:
                return result
            offset += page_size

    def _get_period(self, start_date: str, end_date: str) -> dict[str, Any] | None:
        query = (
            self.client.table("payroll_periods")
            .select("*")
            .eq("start_date", start_date)
            .eq("end_date", end_date)
            .limit(1)
        )
        rows = self.execute(query).data or []
        return dict(rows[0]) if rows else None

    def _create_period(self, start_date: str, end_date: str, actor_id: str) -> dict[str, Any]:
        period = self._get_period(start_date, end_date)
        if period:
            return period
        response = self.execute(
            self.client.table("payroll_periods").insert(
                {"start_date": start_date, "end_date": end_date, "created_by": actor_id}
            ).select("*")
        )
        rows = response.data or []
        if not rows:
            raise FleetManagementError("Payroll period was not returned by the database")
        return dict(rows[0])

    @staticmethod
    def _trip_date(trip: dict[str, Any]) -> str | None:
        return trip.get("shipment_date") or trip.get("trip_date") or trip.get("record_date")

    @classmethod
    def _trip_sort_key(
        cls, trip: dict[str, Any]
    ) -> tuple[datetime, tuple[int, int | str]] | None:
        trip_date = cls._trip_date(trip)
        if not trip_date:
            return None
        value = str(trip_date).strip()
        try:
            timestamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            try:
                timestamp = datetime.combine(date.fromisoformat(value), datetime_time.min)
            except ValueError:
                return None
        if "T" not in value and " " not in value:
            for time_value in (trip.get("time_out"), trip.get("time_in")):
                if not time_value:
                    continue
                try:
                    timestamp = datetime.combine(
                        timestamp.date(), datetime_time.fromisoformat(str(time_value))
                    )
                    break
                except ValueError:
                    continue
        if timestamp.tzinfo is not None:
            timestamp = timestamp.astimezone(timezone.utc).replace(tzinfo=None)

        trip_id = trip.get("trip_id")
        if trip_id is None:
            trip_id = trip.get("id")
        try:
            trip_id_key: tuple[int, int | str] = (1, int(trip_id))
        except (TypeError, ValueError):
            trip_id_key = (0, str(trip_id or ""))
        return timestamp, trip_id_key

    @classmethod
    def _trip_day(cls, trip: dict[str, Any]) -> str | None:
        sort_key = cls._trip_sort_key(trip)
        return sort_key[0].date().isoformat() if sort_key else None

    @classmethod
    def _arrival_day(cls, trip: dict[str, Any]) -> str | None:
        arrival_at = trip.get("arrival_at")
        if arrival_at:
            value = str(arrival_at).strip()
            try:
                timestamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
            except ValueError:
                try:
                    return date.fromisoformat(value[:10]).isoformat()
                except ValueError:
                    return None
            if timestamp.tzinfo is not None:
                timestamp = timestamp.astimezone(timezone.utc).astimezone(
                    timezone(timedelta(hours=8))
                ).replace(tzinfo=None)
            return timestamp.date().isoformat()

        shipment_date = cls._trip_date(trip)
        time_in = trip.get("time_in")
        if not shipment_date or not time_in:
            return None
        try:
            arrival_day = date.fromisoformat(str(shipment_date)[:10])
            arrival_time = datetime_time.fromisoformat(str(time_in).strip())
            departure_time = datetime_time.fromisoformat(str(trip.get("time_out") or "").strip()) if trip.get("time_out") else None
        except ValueError:
            return None
        if departure_time is not None and arrival_time < departure_time:
            arrival_day += timedelta(days=1)
        return arrival_day.isoformat()

    @staticmethod
    def _trip_id(trip: dict[str, Any]) -> Any:
        return trip.get("trip_id") if trip.get("trip_id") is not None else trip.get("id")

    @staticmethod
    def _trip_completion_issue(trip: dict[str, Any]) -> str | None:
        excluded_statuses = {
            "cancelled",
            "canceled",
            "invalid",
            "void",
            "deleted",
            "incomplete",
            "not complete",
            "not completed",
            "pending",
            "in progress",
            "awaiting arrival",
            "awaiting verification",
        }
        for field in ("status", "trip_status", "completion_status"):
            status = " ".join(str(trip.get(field) or "").casefold().split())
            if (
                status in excluded_statuses
                or "cancelled" in status
                or "canceled" in status
                or "incomplete" in status
            ):
                return "Trip is cancelled, invalid, or incomplete"
        revenue_status = str(trip.get("revenue_status") or "").casefold()
        if revenue_status in {"cancelled", "canceled", "invalid", "void", "deleted"}:
            return "Trip is cancelled, invalid, or incomplete"
        for field in ("completed", "is_completed"):
            value = trip.get(field)
            if value is False or str(value).strip().casefold() in {"false", "0", "no"}:
                return "Trip is cancelled, invalid, or incomplete"
        return None

    @staticmethod
    def _route_location_key(value: Any) -> str:
        canonical = canonical_warehouse_code(value)
        if canonical:
            return canonical
        return " ".join(str(value or "").split()).casefold()

    @staticmethod
    def _resolve_trip_driver(
        trip: dict[str, Any],
        drivers_by_id: dict[str, dict[str, Any]],
        drivers_by_name: dict[str, list[dict[str, Any]]],
        drivers_by_last_name: dict[str, list[dict[str, Any]]],
    ) -> tuple[Any, str | None, str]:
        trip_driver_id = trip.get("driver_id")
        driver = drivers_by_id.get(str(trip_driver_id)) if trip_driver_id is not None else None
        trip_driver_name = trip.get("driver_name") or trip.get("name")
        name_key = _normalized_driver_name(trip_driver_name)
        if driver is None and name_key:
            matches = drivers_by_name.get(name_key, [])
            if not matches and len(name_key.split()) == 1:
                matches = drivers_by_last_name.get(name_key.strip(".,"), [])
            if len(matches) == 1:
                driver = matches[0]
        driver_id = driver.get("id") if driver else trip_driver_id
        driver_name = (driver or {}).get("name") or trip_driver_name
        driver_key = (
            f"id:{driver_id}" if driver_id is not None
            else f"name:{_normalized_driver_name(driver_name or 'Unassigned driver')}"
        )
        return driver_id, driver_name, driver_key

    @classmethod
    def _is_reference_candidate(cls, trip: dict[str, Any]) -> bool:
        trip_id = cls._trip_id(trip)
        return bool(
            trip_id is not None
            and cls._trip_sort_key(trip)
            and trip.get("origin")
            and trip.get("destination")
            and cls._trip_completion_issue(trip) is None
        )

    def _reference_assignment(
        self,
        trip: dict[str, Any],
        driver_key: str,
        candidates_by_driver: dict[str, list[dict[str, Any]]],
        period_start: date,
    ) -> dict[str, Any]:
        assignment = {
            "reference_trip_id": None,
            "reference_trip_ism_no": None,
            "reference_trip_date": None,
            "reference_trip_origin": None,
            "reference_trip_destination": None,
            "reference_match_status": "No Reference Trip Found",
            "reference_trip_note": None,
        }
        trip_id = self._trip_id(trip)
        trip_origin = self._route_location_key(trip.get("origin"))
        if not trip_origin:
            return assignment

        period_start_key = datetime.combine(period_start, datetime_time.min)
        reference_candidates = [
            candidate
            for candidate in candidates_by_driver.get(driver_key, [])
            if self._trip_id(candidate) is not None
            and str(self._trip_id(candidate)) != str(trip_id)
            and (candidate_key := self._trip_sort_key(candidate)) is not None
            and candidate_key[0] < period_start_key
            and self._route_location_key(candidate.get("destination")) == trip_origin
        ]
        if not reference_candidates:
            return assignment
        reference = max(reference_candidates, key=self._trip_sort_key)
        assignment["reference_match_status"] = "Reverse Route Matched"

        assignment.update(
            {
                "reference_trip_id": self._trip_id(reference),
                "reference_trip_ism_no": reference.get("ism_no"),
                "reference_trip_date": self._trip_day(reference),
                "reference_trip_origin": reference.get("origin"),
                "reference_trip_destination": reference.get("destination"),
            }
        )
        return assignment

    def cash_advance_records(self) -> list[dict[str, Any]]:
        drivers_by_id = {
            str(driver["id"]): driver.get("name")
            for driver in self.manager.list_drivers()
        }
        records = self._rows("cash_advances")
        for record in records:
            record["driver_name"] = drivers_by_id.get(
                str(record.get("driver_id")), "Unknown driver"
            )
        return sorted(
            records,
            key=lambda record: (
                str(record.get("advance_date") or ""),
                str(record.get("id") or ""),
            ),
            reverse=True,
        )

    def report(self, start_date: str, end_date: str) -> dict[str, Any]:
        start = period_date(start_date, "Start date")
        end = period_date(end_date, "End date")
        if start > end:
            raise ValueError("Start date must be on or before end date")

        period = self._get_period(start_date, end_date)
        drivers = self.manager.list_drivers()
        trip_rows = self.manager.list_trips(include_fuel=False)
        trips_by_id = {
            str(trip.get("id")): trip
            for trip in trip_rows
            if trip.get("id") is not None
        }
        if period and period.get("status") in {"reviewed", "finalized"}:
            saved_items = self._rows("payroll_items", {"payroll_period_id": period["id"]})
            trips = [
                dict(trip)
                for trip in saved_items
                if (trip_day := self._trip_day(trip)) is not None
                and start_date <= trip_day <= end_date
            ]
        else:
            trips = []
            for trip in trip_rows:
                trip_day = self._arrival_day(trip)
                if not trip_day or not start_date <= trip_day <= end_date:
                    continue
                trip = {**trip, "payroll_date": trip_day}
                trips.append(trip)

        allowance_rows = self.manager.list_driver_pay_rates()
        allowances = {
            (int(row["pallet_capacity"]), str(row["route_class"])):
                Decimal(str(row["allowance"]))
            for row in allowance_rows
            if row.get("route_class") in {"short", "long"}
            and row.get("pallet_capacity") is not None
        }
        is_saved_period = bool(
            period and period.get("status") in {"reviewed", "finalized"}
        )
        if (
            not is_saved_period
            and len(allowances) != 6
            and any(trip.get("driver_allowance") is None for trip in trips)
        ):
            raise FleetManagementError(
                "Driver trip allowances are not configured. Apply "
                "supabase_driver_allowance_matrix_migration.sql in Supabase."
            )

        advances = self._rows(
            "cash_advances",
            date_range=("advance_date", start_date, end_date),
        )
        audit_history = (
            self._rows("payroll_audit", {"payroll_period_id": period["id"]})
            if period else []
        )
        overdraft_rows = self._rows("overdraft_transactions")
        drivers_by_id = {str(driver["id"]): driver for driver in drivers}
        drivers_by_name: dict[str, list[dict[str, Any]]] = {}
        drivers_by_last_name: dict[str, list[dict[str, Any]]] = {}
        for driver in drivers:
            name_key = _normalized_driver_name(driver.get("name"))
            if name_key:
                drivers_by_name.setdefault(name_key, []).append(driver)
                last_name_key = name_key.split()[-1].strip(".,")
                if last_name_key:
                    drivers_by_last_name.setdefault(last_name_key, []).append(driver)
        candidates_by_driver: dict[str, list[dict[str, Any]]] = {}
        for candidate in trip_rows:
            if not self._is_reference_candidate(candidate):
                continue
            candidate_driver_id, candidate_driver_name, candidate_driver_key = (
                self._resolve_trip_driver(
                    candidate,
                    drivers_by_id,
                    drivers_by_name,
                    drivers_by_last_name,
                )
            )
            if (
                candidate_driver_id is None
                and len(_normalized_driver_name(candidate_driver_name).split()) < 2
            ):
                continue
            candidates_by_driver.setdefault(candidate_driver_key, []).append(candidate)
        period_status_by_id = {
            str(item["id"]): item.get("status")
            for item in self._rows("payroll_periods")
        }
        finalized_trip_ids = {
            str(item["trip_id"])
            for item in self._rows("payroll_items")
            if period_status_by_id.get(str(item.get("payroll_period_id"))) == "finalized"
            and (not period or str(item.get("payroll_period_id")) != str(period.get("id")))
        }
        rows: list[dict[str, Any]] = []
        issues: list[dict[str, Any]] = []

        for trip in trips:
            trip_id = str(self._trip_id(trip) or "")
            if period and period.get("status") in {"reviewed", "finalized"}:
                row = dict(trip)
                row["payroll_item_id"] = trip.get("id")
                row["id"] = self._trip_id(trip)
                row.setdefault("driver_id", trip.get("driver_id"))
                row.setdefault("driver_name", trip.get("driver_name"))
                row.setdefault("payroll_date", self._trip_day(trip))
                row["rate"] = trip.get("rate")
                row["driver_allowance"] = trip.get("rate")
                row["trip_classification"] = trip.get("trip_classification")
                driver_id, driver_name, driver_key = self._resolve_trip_driver(
                    row,
                    drivers_by_id,
                    drivers_by_name,
                    drivers_by_last_name,
                )
                row["driver_id"] = driver_id
                row["driver_name"] = driver_name or "Unassigned driver"
                row["driver_key"] = driver_key
                row["eligible"] = True
                row["issue"] = None
                rows.append(row)
                continue
            if self._trip_completion_issue(trip):
                continue
            driver_id, driver_name, driver_key = self._resolve_trip_driver(
                trip,
                drivers_by_id,
                drivers_by_name,
                drivers_by_last_name,
            )
            classification = trip.get("trip_classification")
            capacity = trip.get("pallet_capacity")
            rate = trip_pay_rate(trip, allowances)
            issue = None
            if not trip.get("origin") or not trip.get("destination"):
                issue = "Missing origin or destination"
            elif trip.get("driver_allowance") is None and capacity is None:
                issue = "Missing trailer pallet capacity"
            elif (
                trip.get("driver_allowance") is None
                and classification not in {"short", "long"}
            ):
                issue = "Missing short/long trip classification"
            elif rate is None:
                issue = "No allowance configured for this capacity and trip type"
            elif trip_id in finalized_trip_ids:
                issue = "Already included in a finalized payroll"
            row = {
                **trip,
                "id": trip.get("id"),
                "driver_id": driver_id,
                "driver_key": driver_key,
                "payroll_date": trip.get("payroll_date"),
                "driver_name": driver_name or "Unassigned driver",
                "trip_classification": classification,
                "driver_allowance": str(rate) if rate is not None else None,
                "rate": str(rate) if rate is not None else None,
                "eligible": issue is None,
                "issue": issue,
            }
            if issue and issue != REFERENCE_ONLY_NOT_PAYABLE:
                issues.append(row)
            rows.append(row)

        existing_trip_ids = {
            str(trip_id)
            for row in rows
            if (trip_id := self._trip_id(row)) is not None
        }
        rows_by_driver: dict[str, list[dict[str, Any]]] = {}
        eligible_rows_by_driver: dict[str, list[dict[str, Any]]] = {}
        for row in rows:
            row.update({
                "reference_trip_id": None,
                "reference_trip_ism_no": None,
                "reference_trip_date": None,
                "reference_trip_origin": None,
                "reference_trip_destination": None,
                "reference_match_status": "No Reference Trip Found",
                "reference_trip_note": None,
            })
            rows_by_driver.setdefault(row["driver_key"], []).append(row)
            if row.get("eligible"):
                eligible_rows_by_driver.setdefault(row["driver_key"], []).append(row)

        reference_only_ids: set[str] = set()
        for driver_key, driver_rows in rows_by_driver.items():
            first_trip = min(
                driver_rows,
                key=lambda row: self._trip_sort_key(row) or (datetime.max, (0, "")),
            )
            first_trip.update(
                self._reference_assignment(
                    first_trip, driver_key, candidates_by_driver, start
                )
            )
            if driver_key not in eligible_rows_by_driver:
                continue
            reference_trip_id = first_trip.get("reference_trip_id")
            if reference_trip_id is None:
                continue
            reference_id = str(reference_trip_id)
            if reference_id in existing_trip_ids or reference_id in reference_only_ids:
                continue
            reference_trip = trips_by_id.get(reference_id)
            if reference_trip is None:
                continue
            payroll_trip = eligible_rows_by_driver[driver_key][0]
            reference_only = {
                **reference_trip,
                "id": reference_trip_id,
                "driver_id": payroll_trip["driver_id"],
                "driver_key": driver_key,
                "driver_name": payroll_trip["driver_name"],
                "payroll_date": self._trip_day(reference_trip),
                "trip_classification": (
                    reference_trip.get("trip_classification")
                    or trip_classification(
                        reference_trip.get("origin"),
                        reference_trip.get("destination"),
                    )
                ),
                "driver_allowance": "0.00",
                "rate": "0.00",
                "eligible": False,
                "issue": REFERENCE_ONLY_NOT_PAYABLE,
                "reference_only": True,
            }
            rows.append(reference_only)
            reference_only_ids.add(reference_id)
        rows.sort(
            key=lambda row: self._trip_sort_key(row) or (datetime.max, (0, ""))
        )

        by_driver: dict[str, dict[str, Any]] = {}
        for driver in drivers:
            driver_id = str(driver["id"])
            driver_key = f"id:{driver_id}"
            by_driver[driver_key] = {
                "driver_id": driver["id"],
                "driver_key": driver_key,
                "driver_name": driver["name"],
                "trips": [],
                "cash_advances": [],
                "opening_overdraft": Decimal("0.00"),
                "new_overdraft": Decimal("0.00"),
                "overdraft_deductions": Decimal("0.00"),
                "overdraft_transactions": [],
            }
        for row in rows:
            driver_key = row["driver_key"]
            driver = by_driver.get(driver_key)
            if driver is None:
                driver = {
                    "driver_id": None,
                    "driver_key": driver_key,
                    "driver_name": row["driver_name"],
                    "trips": [],
                    "cash_advances": [],
                    "opening_overdraft": Decimal("0.00"),
                    "new_overdraft": Decimal("0.00"),
                    "overdraft_deductions": Decimal("0.00"),
                    "overdraft_transactions": [],
                }
                by_driver[driver_key] = driver
            driver["trips"].append(row)
        for advance in advances:
            driver = by_driver.get(f"id:{advance.get('driver_id')}")
            if driver:
                driver["cash_advances"].append(advance)
        for transaction in overdraft_rows:
            driver = by_driver.get(f"id:{transaction.get('driver_id')}")
            if not driver or str(transaction.get("effective_date", "")) > end_date:
                continue
            driver["overdraft_transactions"].append(transaction)
            kind = transaction.get("transaction_type")
            amount = Decimal(str(transaction.get("amount", 0)))
            if kind == "opening":
                driver["opening_overdraft"] += amount
            elif kind == "new":
                driver["new_overdraft"] += amount
            elif kind == "deduction":
                driver["overdraft_deductions"] += amount

        summaries = []
        for driver in by_driver.values():
            valid_trips = [trip for trip in driver["trips"] if trip.get("eligible")]
            if not valid_trips:
                continue
            balance = max(
                driver["opening_overdraft"] + driver["new_overdraft"]
                - driver["overdraft_deductions"], Decimal("0.00")
            )
            totals = calculate_driver_payroll(
                valid_trips, driver["cash_advances"], balance
            )
            summaries.append(
                {
                    "driver_id": driver["driver_id"],
                    "driver_key": driver["driver_key"],
                    "driver_name": driver["driver_name"],
                    "total_trips": len(valid_trips),
                    "opening_overdraft": str(driver["opening_overdraft"]),
                    "new_overdraft": str(driver["new_overdraft"]),
                    "overdraft_transactions": driver["overdraft_transactions"],
                    **{key: str(value) for key, value in totals.items()},
                }
            )

        if period and period.get("status") == "finalized":
            summary_rows = self._rows(
                "payroll_summaries", {"payroll_period_id": period["id"]}
            )
            if summary_rows:
                eligible_driver_keys = {
                    driver["driver_key"] for driver in summaries
                }
                summaries = [
                    {
                        **{
                            key: str(value) if isinstance(value, Decimal) else value
                            for key, value in row.items()
                        },
                        "overdraft_balance": row.get("remaining_overdraft", "0"),
                        "driver_key": f"id:{row['driver_id']}",
                        "overdraft_transactions": by_driver.get(
                            f"id:{row['driver_id']}", {}
                        ).get("overdraft_transactions", []),
                    }
                    for row in summary_rows
                    if f"id:{row['driver_id']}" in eligible_driver_keys
                ]
        return {
            "period": period,
            "drivers": summaries,
            "trips": rows,
            "issues": issues,
            "cash_advances": advances,
            "audit_history": sorted(
                audit_history,
                key=lambda entry: str(entry.get("created_at", "")),
                reverse=True,
            ),
            "status": period.get("status", "draft") if period else "draft",
        }

    def review(self, start_date: str, end_date: str, actor_id: str) -> dict[str, Any]:
        current = self.report(start_date, end_date)
        if current["status"] == "finalized":
            raise ValueError("Finalized payroll cannot be reviewed or edited")
        if current["issues"]:
            raise ValueError("Resolve all flagged trips before reviewing this payroll")
        if any(
            trip.get("eligible") and (not trip.get("driver_id") or not trip.get("ism_no"))
            for trip in current["trips"]
        ):
            raise ValueError(
                "Assign each payroll trip to a registered driver and provide its "
                "ISM number before reviewing this payroll"
            )
        period = self._create_period(start_date, end_date, actor_id)
        if period.get("status") != "draft":
            raise ValueError("Only a draft payroll can be reviewed")
        items = [
            {
                "payroll_period_id": period["id"],
                "trip_id": trip["id"],
                "driver_id": trip["driver_id"],
                "driver_name": trip["driver_name"],
                "trip_date": trip["payroll_date"],
                "ism_no": trip["ism_no"],
                "origin": trip["origin"],
                "destination": trip["destination"],
                "rate": trip["rate"],
                "pallet_capacity": trip["pallet_capacity"],
                "trip_classification": trip["trip_classification"],
                "driver_allowance": trip["driver_allowance"],
                "truck_route_rate": trip.get("truck_route_rate"),
            }
            for trip in current["trips"]
            if trip.get("eligible")
        ]
        if items:
            response = self.execute(
                self.client.table("payroll_items").insert(items).select("*")
            )
            if getattr(response, "data", None) is None:
                raise FleetManagementError("Payroll trip details could not be saved")
        self.execute(
            self.client.table("payroll_periods")
            .update({
                "status": "reviewed",
                "reviewed_by": actor_id,
                "reviewed_at": datetime.now(timezone.utc).isoformat(),
            })
            .eq("id", period["id"])
        )
        self.execute(
            self.client.table("payroll_audit").insert(
                {
                    "payroll_period_id": period["id"],
                    "actor_id": actor_id,
                    "action": "reviewed",
                    "details": {"trip_count": len(items)},
                }
            )
        )
        return self.report(start_date, end_date)

    def add_cash_advance(
        self,
        start_date: str,
        end_date: str,
        driver_id: int,
        advance_date: str,
        amount: Any,
        remarks: str | None,
        reference: str | None,
        actor_id: str,
    ) -> dict[str, Any]:
        start = period_date(start_date, "Start date")
        end = period_date(end_date, "End date")
        day = period_date(advance_date, "Advance date")
        if start > end or day < start or day > end:
            raise ValueError("Cash advance date must be within the payroll period")
        try:
            value = Decimal(str(amount))
        except (InvalidOperation, TypeError) as exc:
            raise ValueError("Cash advance amount must be a positive number") from exc
        if not value.is_finite() or value <= 0 or value > Decimal("9999999999.99"):
            raise ValueError("Cash advance amount must be a positive number within the supported limit")
        if value != value.quantize(Decimal("0.01")):
            raise ValueError("Cash advance amount cannot have more than two decimal places")
        if not self.manager._exists("drivers", driver_id):
            raise ValueError("Driver does not exist")
        period = self._create_period(start_date, end_date, actor_id)
        if period.get("status") != "draft":
            raise ValueError("Cash advances cannot be changed after payroll review")
        finalized_periods = self._rows("payroll_periods", {"status": "finalized"})
        if any(
            str(item.get("start_date", "")) <= advance_date
            <= str(item.get("end_date", ""))
            for item in finalized_periods
        ):
            raise ValueError(
                "Cash advances cannot be added for dates in a finalized payroll period"
            )
        if reference:
            existing = self._rows("cash_advances", {"reference": reference})
            if existing:
                raise ValueError("A cash advance with this reference already exists")
        response = self.execute(
            self.client.table("cash_advances").insert(
                {
                    "payroll_period_id": period["id"],
                    "driver_id": driver_id,
                    "advance_date": advance_date,
                    "amount": str(value.quantize(Decimal("0.01"))),
                    "remarks": remarks,
                    "reference": reference,
                    "created_by": actor_id,
                }
            ).select("*")
        )
        rows = response.data or []
        if not rows:
            raise FleetManagementError("Cash advance was not returned by the database")
        advance = dict(rows[0])
        self.execute(
            self.client.table("payroll_audit").insert(
                {
                    "payroll_period_id": period["id"],
                    "actor_id": actor_id,
                    "action": "cash_advance_added",
                    "details": {"cash_advance_id": advance["id"], "amount": str(value)},
                }
            )
        )
        return advance

    def delete_cash_advance(self, advance_id: int, actor_id: str) -> dict[str, Any]:
        rows = self._rows("cash_advances", {"id": advance_id})
        if not rows:
            raise ValueError("Cash advance does not exist")
        advance = dict(rows[0])
        period = self._rows("payroll_periods", {"id": advance["payroll_period_id"]})
        if not period:
            raise ValueError("Payroll period does not exist")
        if period[0].get("status") != "draft":
            raise ValueError("Cash advances cannot be changed after payroll review")

        advance_day = str(advance.get("advance_date") or "")
        finalized_periods = self._rows("payroll_periods", {"status": "finalized"})
        if any(
            str(item.get("start_date", "")) <= advance_day
            <= str(item.get("end_date", ""))
            for item in finalized_periods
        ):
            raise ValueError(
                "Cash advances cannot be deleted from a finalized payroll period"
            )

        self.execute(
            self.client.table("cash_advances").delete().eq("id", advance_id)
        )
        if self._rows("cash_advances", {"id": advance_id}):
            raise FleetManagementError("Cash advance could not be deleted")
        self.execute(
            self.client.table("payroll_audit").insert(
                {
                    "payroll_period_id": advance["payroll_period_id"],
                    "actor_id": actor_id,
                    "action": "cash_advance_deleted",
                    "details": {
                        "cash_advance_id": advance_id,
                        "amount": str(advance.get("amount")),
                        "advance_date": advance_day,
                    },
                }
            )
        )
        return advance

    def add_overdraft(
        self,
        driver_id: int,
        transaction_type: str,
        amount: Any,
        effective_date: str,
        remarks: str | None,
        actor_id: str,
    ) -> dict[str, Any]:
        if transaction_type not in {"opening", "new"}:
            raise ValueError("Overdraft transaction must be opening or new")
        period_date(effective_date, "Effective date")
        try:
            value = Decimal(str(amount))
        except (InvalidOperation, TypeError) as exc:
            raise ValueError("Overdraft amount must be a positive number") from exc
        if not value.is_finite() or value <= 0 or value > Decimal("9999999999.99"):
            raise ValueError("Overdraft amount must be a positive number within the supported limit")
        if value != value.quantize(Decimal("0.01")):
            raise ValueError("Overdraft amount cannot have more than two decimal places")
        if not self.manager._exists("drivers", driver_id):
            raise ValueError("Driver does not exist")
        response = self.execute(
            self.client.table("overdraft_transactions").insert(
                {
                    "driver_id": driver_id,
                    "transaction_type": transaction_type,
                    "amount": str(value.quantize(Decimal("0.01"))),
                    "effective_date": effective_date,
                    "remarks": remarks,
                    "created_by": actor_id,
                }
            ).select("*")
        )
        rows = response.data or []
        if not rows:
            raise FleetManagementError("Overdraft transaction was not returned by the database")
        transaction = dict(rows[0])
        self.execute(
            self.client.table("payroll_audit").insert(
                {
                    "actor_id": actor_id,
                    "action": "overdraft_transaction_added",
                    "details": {
                        "overdraft_transaction_id": transaction["id"],
                        "driver_id": driver_id,
                        "transaction_type": transaction_type,
                        "amount": str(value),
                    },
                }
            )
        )
        return transaction

    def finalize(self, start_date: str, end_date: str, settle_overdraft: bool, actor_id: str) -> dict[str, Any]:
        report = self.report(start_date, end_date)
        if not report["period"] or report["status"] != "reviewed":
            raise ValueError("Review the payroll before finalizing it")
        if report["issues"]:
            raise ValueError("Payroll contains trips requiring review")
        response = self.execute(
            self.client.rpc(
                "finalize_payroll_period",
                {
                    "p_period_id": report["period"]["id"],
                    "p_actor_id": actor_id,
                    "p_settle_overdraft": settle_overdraft,
                },
            )
        )
        if not response.data:
            raise FleetManagementError("Payroll finalization returned no result")
        return self.report(start_date, end_date)
