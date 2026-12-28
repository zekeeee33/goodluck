import json
import os
import re
import tempfile
import time
import unittest
from decimal import Decimal
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import Mock, patch

import app as web_app
import payroll_pdf_report
from PIL import Image
from fleet_management import FleetManagementError, FleetManager, _supabase_project_url
from manifest_ocr import canonical_warehouse_code, extract_manifest_fields, truck_route_rate
from openpyxl import load_workbook
from payroll import calculate_driver_payroll, period_date, trip_rate
from report_branding import REPORT_ADDRESS
from werkzeug.exceptions import MethodNotAllowed


def assert_excel_report_branding(test_case, workbook):
    for worksheet in workbook.worksheets:
        test_case.assertEqual(worksheet["B2"].value, REPORT_ADDRESS)
        test_case.assertEqual(len(worksheet._images), 1)


class TripDeletionTests(unittest.TestCase):
    def test_admin_can_delete_historical_trip_and_dispatcher_cannot(self):
        delete_trip = Mock()
        manager = SimpleNamespace(delete_trip=delete_trip)
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "get_manager", return_value=manager):
            client = web_app.app.test_client()
            with client.session_transaction() as browser_session:
                browser_session["csrf_token"] = "test-csrf-token"

            response = client.delete(
                "/api/trips/42",
                headers={"X-CSRF-Token": "test-csrf-token"},
            )

            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json["message"], "Record deleted")
            delete_trip.assert_called_once_with(42)

            with patch.object(web_app, "_is_dispatcher", return_value=True):
                dispatcher_response = client.delete(
                    "/api/trips/42",
                    headers={"X-CSRF-Token": "test-csrf-token"},
                )

            self.assertEqual(dispatcher_response.status_code, 403)
            delete_trip.assert_called_once_with(42)

    def test_dispatch_linked_trip_delete_returns_clear_integrity_message(self):
        manager = FleetManager(client=Mock())
        with patch.object(
            manager,
            "_delete",
            side_effect=FleetManagementError(
                "Supabase request failed: {'code': '23503', "
                "'constraint': 'dispatch_movements_canonical_trip_id_fkey'}"
            ),
        ):
            with self.assertRaisesRegex(
                FleetManagementError,
                "linked to a completed dispatch movement",
            ):
                manager.delete_trip(233)

    def test_dispatch_linked_trip_delete_api_returns_actionable_error(self):
        manager = SimpleNamespace(
            delete_trip=Mock(
                side_effect=FleetManagementError(
                    "This trip is linked to a completed dispatch movement and "
                    "cannot be deleted. The movement history must be preserved."
                )
            )
        )
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "get_manager", return_value=manager):
            client = web_app.app.test_client()
            with client.session_transaction() as browser_session:
                browser_session["csrf_token"] = "test-csrf-token"
            response = client.delete(
                "/api/trips/233",
                headers={"X-CSRF-Token": "test-csrf-token"},
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn(
            "linked to a completed dispatch movement",
            response.json["error"],
        )

    def test_admin_historical_trip_rows_include_delete_action(self):
        app_js_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "app.js"
        )
        with open(app_js_path, encoding="utf-8") as app_js_file:
            app_js = app_js_file.read()

        legacy_rows = app_js.split("const legacyRows = isAdmin", 1)[1].split(
            "return `", 1
        )[0]
        self.assertIn(
            "tableMarkup(state.data.trips || [], RESOURCE_CONFIG.trips.columns, "
            "RESOURCE_CONFIG.trips.api",
            legacy_rows,
        )
        self.assertIn('rowAction: "trip-details"', legacy_rows)
        self.assertIn("editTrips: true", legacy_rows)
        self.assertIn('data-action="edit-trip-record"', app_js)
        dispatch_markup = app_js.split("function renderDispatchWorkflow()", 1)[1].split(
            "function tripRecordsQueryKey()", 1
        )[0]
        movement_card_markup = app_js.split("function dispatchMovementCard", 1)[1].split(
            "function dispatchCompletedMovementListItem", 1
        )[0]
        self.assertIn("if (isAdmin)", movement_card_markup)
        self.assertIn('data-action="dispatch-delete-movement"', movement_card_markup)
        self.assertIn(
            '${tab === "completed" ? `${legacyRows}${tripDetailsDialogMarkup()}` : ""}',
            dispatch_markup,
        )
        self.assertIn('data-action="delete"', app_js)


class CompletedDispatchDeletionTests(unittest.TestCase):
    def test_completed_movement_delete_calls_admin_rpc(self):
        movement_id = "5dd630a5-832d-4c28-89bf-2bf84c725cc7"
        manager = SimpleNamespace(client=Mock())
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "get_manager", return_value=manager), patch.object(
            web_app,
            "_dispatch_rpc",
            return_value={"deleted": True, "trip_id": 42, "document_paths": []},
        ) as dispatch_rpc:
            client = web_app.app.test_client()
            with client.session_transaction() as browser_session:
                browser_session["csrf_token"] = "test-csrf-token"

            response = client.delete(
                f"/api/dispatch/movements/{movement_id}",
                headers={"X-CSRF-Token": "test-csrf-token"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["trip_id"], 42)
        dispatch_rpc.assert_called_once_with(
            "admin_delete_dispatch_movement",
            {"p_movement_id": movement_id},
        )

    def test_open_movement_delete_does_not_require_a_trip_id(self):
        movement_id = "5dd630a5-832d-4c28-89bf-2bf84c725cc7"
        manager = SimpleNamespace(client=Mock())
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "get_manager", return_value=manager), patch.object(
            web_app,
            "_dispatch_rpc",
            return_value={"deleted": True, "trip_id": None, "document_paths": []},
        ):
            client = web_app.app.test_client()
            with client.session_transaction() as browser_session:
                browser_session["csrf_token"] = "test-csrf-token"

            response = client.delete(
                f"/api/dispatch/movements/{movement_id}",
                headers={"X-CSRF-Token": "test-csrf-token"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json["trip_id"])
        self.assertEqual(response.json["message"], "Movement deleted.")

    def test_completed_dispatch_delete_warns_when_document_cleanup_fails(self):
        movement_id = "5dd630a5-832d-4c28-89bf-2bf84c725cc7"
        storage = Mock()
        storage.from_.return_value.remove.side_effect = RuntimeError("storage unavailable")
        manager = SimpleNamespace(client=SimpleNamespace(storage=storage))
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "get_manager", return_value=manager), patch.object(
            web_app,
            "_dispatch_rpc",
            return_value={
                "deleted": True,
                "trip_id": 42,
                "document_paths": ["movement/departure/document.jpg"],
            },
        ):
            client = web_app.app.test_client()
            with client.session_transaction() as browser_session:
                browser_session["csrf_token"] = "test-csrf-token"

            response = client.delete(
                f"/api/dispatch/movements/{movement_id}",
                headers={"X-CSRF-Token": "test-csrf-token"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn("documents could not be removed", response.json["warning"])

    def test_movement_delete_migration_keeps_admin_and_financial_guards(self):
        migration_path = os.path.join(
            os.path.dirname(__file__),
            "..",
            "Sql snippets",
            "supabase_dispatch_movement_admin_deletion_migration.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        self.assertIn(
            "if not public.dispatch_is_admin() then",
            migration,
        )
        self.assertIn("delete from public.dispatch_movement_audit", migration)
        self.assertIn("delete from public.dispatch_movements", migration)
        self.assertIn("when foreign_key_violation then", migration)
        self.assertIn("protected financial records", migration)
        self.assertNotIn("Only completed trips can be deleted", migration)


class AdminTripRecordsTests(unittest.TestCase):
    def test_trip_records_api_requires_administrator_role(self):
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "_user_role", return_value="dispatcher"), patch.object(
            web_app, "_dispatch_rpc"
        ) as dispatch_rpc:
            response = web_app.app.test_client().get("/api/admin/trip-records")

        self.assertEqual(response.status_code, 403)
        dispatch_rpc.assert_not_called()

    def test_trip_records_api_uses_paginated_authenticated_rpc(self):
        report = {
            "records": [{"id": 42, "status": "completed"}],
            "total": 1,
            "page": 2,
            "page_size": 50,
            "summary": {"total_trips": 1},
            "filters": {"origins": ["DAV1"]},
        }
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(
            web_app, "_dispatch_rpc", return_value=report
        ) as dispatch_rpc:
            response = web_app.app.test_client().get(
                "/api/admin/trip-records?page=2&page_size=50"
                "&search=ISM-42&date_from=2026-01-01&origin=DAV1"
                "&load_type=NO_LOAD&sort=trip_id&sort_dir=asc"
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), report)
        dispatch_rpc.assert_called_once_with(
            "admin_trip_records_page",
            {
                "p_page": 2,
                "p_page_size": 50,
                "p_search": "ISM-42",
                "p_date_from": "2026-01-01",
                "p_date_to": None,
                "p_origin": "DAV1",
                "p_destination": "",
                "p_driver": "",
                "p_load_type": "NO_LOAD",
                "p_status": "",
                "p_sort": "trip_id",
                "p_sort_dir": "asc",
            },
        )

    def test_trip_records_api_rejects_invalid_filters(self):
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "_dispatch_rpc") as dispatch_rpc:
            response = web_app.app.test_client().get(
                "/api/admin/trip-records?page_size=500"
            )

        self.assertEqual(response.status_code, 400)
        dispatch_rpc.assert_not_called()

    def test_trip_records_migration_has_admin_rls_and_read_only_rpc(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..", "Sql snippets",
            "supabase_trip_records_migration.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        self.assertIn("create policy trip_records_admin_read", migration)
        self.assertIn("using (public.dispatch_is_admin())", migration)
        self.assertIn("if auth.uid() is null or not public.dispatch_is_admin()", migration)
        self.assertIn("security definer", migration)
        self.assertIn("if p_page is null or p_page < 1", migration)
        self.assertNotIn("p_page < 14", migration)
        self.assertIn("p_page_size not in (10, 25, 50, 100)", migration)
        self.assertIn(
            "coalesce(nullif(trailer.plate_number, ''), nullif(trip.trailer_plate_no, '')) as trailer_plate",
            migration,
        )
        self.assertIn(
            "else coalesce(nullif(btrim(trip.plate_no), ''), truck.plate_number)",
            migration,
        )
        self.assertIn("else null", migration)
        self.assertIn("'pending_arrivals'", migration)
        self.assertIn("'driver_route_summary'", migration)
        self.assertIn("count(*) as total_trips\n        from filtered_records", migration)

    def test_trip_records_keeps_matching_trailer_plate_out_of_truck_column(self):
        migration_dir = os.path.join(os.path.dirname(__file__), "..", "Sql snippets")
        for filename in (
            "supabase_trip_records_migration.sql",
            "supabase_trip_reports_migration.sql",
            "supabase_revenue_dashboard_migration.sql",
        ):
            with open(os.path.join(migration_dir, filename), encoding="utf-8") as migration_file:
                migration = migration_file.read()
            self.assertIn("upper(btrim(trip.plate_no))", migration, filename)
            self.assertIn("nullif(trailer.plate_number, '')", migration, filename)
            self.assertIn("then truck.plate_number", migration, filename)
            self.assertIn("else null", migration, filename)

        with open(
            os.path.join(migration_dir, "supabase_trip_records_migration.sql"),
            encoding="utf-8",
        ) as migration_file:
            migration = migration_file.read()
        self.assertIn(
            "coalesce(\n                nullif(trailer.plate_number, ''),\n"
            "                nullif(trip.trailer_plate_no, '')\n"
            "            ) as trailer_plate",
            migration,
        )

    def test_trip_records_interface_uses_operations_menu_and_filters(self):
        app_js_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "app.js"
        )
        index_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "index.html"
        )
        style_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "style.css"
        )
        with open(app_js_path, encoding="utf-8") as app_js_file:
            app_js = app_js_file.read()
        with open(index_path, encoding="utf-8") as index_file:
            index_html = index_file.read()
        with open(style_path, encoding="utf-8") as style_file:
            style_css = style_file.read()

        self.assertIn('href="#trip-records" data-page="trip-records" data-role="administrator"', index_html)
        self.assertIn('href="#trip-reports" data-page="trip-reports" data-role="administrator"', index_html)
        self.assertIn("View and monitor all recorded trips.", index_html)
        trip_records_markup = app_js.split("function renderTripRecords()", 1)[1].split(
            "function openTripRecordDetails", 1
        )[0]
        self.assertIn("Trip Records", trip_records_markup)
        self.assertIn("renderDriverRouteSummary(records.driverRouteSummary)", trip_records_markup)
        self.assertIn("Summary per driver", app_js)
        self.assertIn('class="trip-driver-route-summary-total-heading">Total</th>', app_js)
        self.assertIn("trip-driver-route-summary-path", app_js)
        self.assertIn(".trip-driver-route-summary-path", style_css)
        self.assertIn("var(--surface-soft)", style_css)
        self.assertIn('<details class="trip-record-filter-disclosure"', trip_records_markup)
        self.assertIn('aria-label="Trip record filters"', trip_records_markup)
        self.assertNotIn("trip-duplicate-panel", trip_records_markup)
        settings_markup = app_js.split("function renderSettings()", 1)[1].split(
            "async function submitSettingsForm", 1
        )[0]
        self.assertIn('["duplicate-trips", "Duplicate trips"]', app_js)
        self.assertIn('state.settings.section === "duplicate-trips"', settings_markup)
        self.assertIn("renderDuplicateTripSettings()", settings_markup)
        self.assertNotIn('data-action="new-record"', trip_records_markup)
        self.assertNotIn('data-action="delete"', trip_records_markup)
        self.assertNotIn('data-action="edit-trip"', trip_records_markup)
        self.assertIn(
            'state.tripRecords.filters_open = event.target.open;',
            app_js,
        )

    def test_trip_records_exposes_admin_edit_for_all_records(self):
        app_js_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "app.js"
        )
        with open(app_js_path, encoding="utf-8") as app_js_file:
            app_js = app_js_file.read()

        trip_records_markup = app_js.split("function renderTripRecords()", 1)[1].split(
            "function openTripRecordDetails", 1
        )[0]
        self.assertIn("${tripDetailsDialogMarkup()}", trip_records_markup)
        self.assertIn(
            '<td data-label="Action"><button class="button button-secondary button-small" data-action="edit-trip-record"',
            trip_records_markup,
        )
        self.assertIn('state.data?.user?.role === "administrator"', app_js)
        self.assertIn("Only administrators can edit trip records.", app_js)
        edit_handler = app_js.split(
            'if (button.dataset.action === "edit-trip-record") {', 1
        )[1].split('if (button.dataset.action === "trip-details")', 1)[0]
        self.assertIn("tripRecord.details", edit_handler)
        self.assertIn("Could not load this trip for editing.", edit_handler)


class AdminTripReportsTests(unittest.TestCase):
    def setUp(self):
        self.client = web_app.app.test_client()
        self.config_patch = patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        )
        self.config_patch.start()
        self.addCleanup(self.config_patch.stop)

    def test_report_preview_uses_combined_multi_select_filters(self):
        report = {
            "records": [{
                "id": 91, "ism_no": "ISM-91", "status": "completed",
                "origin": "Manila", "destination": "Cavite",
            }],
            "total": 1,
            "page": 2,
            "page_size": 25,
            "summary": {"total_trips": 1, "total_distance": 20},
        }
        with patch.object(web_app, "_dispatch_rpc", return_value=report) as rpc:
            response = self.client.get(
                "/api/admin/trip-reports?report_type=driver&page=2&page_size=25"
                "&date_from=2026-01-01&date_to=2026-01-31"
                "&driver_id=4&driver_id=5&truck_id=8&trailer_id=11&origin=Manila"
                "&destination=Cavite&route=3&status=completed"
            )

        self.assertEqual(response.status_code, 200)
        result = response.get_json()
        self.assertEqual(result["records"], report["records"])
        self.assertEqual(result["total"], 1)
        self.assertEqual(result["total_unique_routes"], 1)
        self.assertEqual(result["total_drivers"], 1)
        self.assertEqual(result["route_summaries"][0]["total_trips"], 1)
        rpc.assert_called_once_with("admin_trip_report_page", {
            "p_page": 1,
            "p_page_size": 100,
            "p_search": "",
            "p_date_from": "2026-01-01",
            "p_date_to": "2026-01-31",
            "p_driver_ids": [4, 5],
            "p_truck_ids": [8],
            "p_trailer_ids": [11],
            "p_origins": ["Manila"],
            "p_destinations": ["Cavite"],
            "p_routes": ["3"],
            "p_statuses": ["completed"],
            "p_report_type": "driver",
        })

    def test_report_preview_includes_matching_trips_with_any_status(self):
        report = {
            "records": [
                {"id": 91, "status": "completed", "origin": "Manila"},
                {"id": 92, "status": "awaiting_arrival", "origin": "Manila"},
                {"id": 93, "status": "recorded", "origin": "Manila"},
            ],
            "total": 3,
            "page": 1,
            "page_size": 100,
            "summary": {"total_trips": 3},
        }
        with patch.object(web_app, "_dispatch_rpc", return_value=report):
            response = self.client.get(
                "/api/admin/trip-reports?date_from=2026-11-02&date_to=2026-11-02"
            )

        self.assertEqual(response.status_code, 200)
        result = response.get_json()
        self.assertEqual([trip["status"] for trip in result["records"]], [
            "completed", "awaiting_arrival", "recorded",
        ])
        self.assertEqual(result["total"], 3)

    def test_report_options_are_admin_only(self):
        with patch.object(web_app, "_user_role", return_value="dispatcher"), patch.object(
            web_app, "_dispatch_rpc"
        ) as rpc:
            response = self.client.get("/api/admin/trip-reports/options")

        self.assertEqual(response.status_code, 403)
        rpc.assert_not_called()

    def test_report_options_endpoint_calls_options_rpc(self):
        options = {
            "drivers": [{"id": 2, "name": "Report Driver"}],
            "trucks": [{"id": 3, "plate_number": "ABC-123"}],
            "trailers": [{"id": 4, "plate_number": "TRL-4"}],
            "origins": ["Manila"],
            "destinations": ["Cavite"],
            "routes": [{"value": "3", "label": "Route 3"}],
            "statuses": [{"value": "completed", "label": "Completed"}],
        }
        with patch.object(web_app, "_dispatch_rpc", return_value=options) as rpc:
            response = self.client.get("/api/admin/trip-reports/options")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), options)
        rpc.assert_called_once_with("admin_trip_report_options")

    def test_duplicate_scan_checks_all_trip_records_and_groups_normalized_ism_numbers(self):
        records = [
            {
                "id": 12,
                "ism_no": "  ISM-42 ",
                "shipment_date": "2026-01-02",
                "origin": "Manila",
                "destination": "Cavite",
                "driver_name": "Jane Doe",
            },
            {
                "id": 11,
                "ism_no": "ism-42",
                "shipment_date": "2026-01-01",
                "origin": "Manila",
                "destination": "Cavite",
                "driver_name": "Jane Doe",
            },
            {"id": 10, "ism_no": "   "},
            {"id": 9, "ism_no": "ISM-99"},
        ]
        with patch.object(
            web_app, "_trip_report_all_records", return_value=(records, {})
        ) as load_all:
            response = self.client.get("/api/admin/trip-duplicates")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {
            "groups": [{
                "key": "ism-42",
                "ism_no": "ISM-42",
                "trips": [
                    {
                        "id": 12,
                        "ism_no": "  ISM-42 ",
                        "trip_date": None,
                        "shipment_date": "2026-01-02",
                        "origin": "Manila",
                        "destination": "Cavite",
                        "driver_name": "Jane Doe",
                        "truck_plate": None,
                        "trailer_plate": None,
                        "load_details": None,
                        "status": None,
                    },
                    {
                        "id": 11,
                        "ism_no": "ism-42",
                        "trip_date": None,
                        "shipment_date": "2026-01-01",
                        "origin": "Manila",
                        "destination": "Cavite",
                        "driver_name": "Jane Doe",
                        "truck_plate": None,
                        "trailer_plate": None,
                        "load_details": None,
                        "status": None,
                    },
                ],
            }],
            "total_groups": 1,
            "total_trips": 2,
        })
        load_all.assert_called_once_with({
            "p_page": 1,
            "p_page_size": 100,
            "p_search": "",
            "p_date_from": None,
            "p_date_to": None,
            "p_driver_ids": [],
            "p_truck_ids": [],
            "p_trailer_ids": [],
            "p_origins": [],
            "p_destinations": [],
            "p_routes": [],
            "p_statuses": [],
            "p_report_type": "all",
        })

    def test_duplicate_scan_is_admin_only(self):
        with patch.object(web_app, "_user_role", return_value="dispatcher"), patch.object(
            web_app, "_trip_report_all_records"
        ) as load_all:
            response = self.client.get("/api/admin/trip-duplicates")

        self.assertEqual(response.status_code, 403)
        load_all.assert_not_called()

    def test_trip_report_metadata_uses_names_and_averages_only_valid_revenue(self):
        metadata = web_app._trip_report_metadata(
            {
                "p_report_type": "driver",
                "p_date_from": "2026-01-01",
                "p_date_to": "2026-01-31",
                "p_search": "",
                "p_driver_ids": [2],
                "p_truck_ids": [],
                "p_trailer_ids": [],
                "p_origins": [],
                "p_destinations": ["Cavite"],
                "p_routes": [],
                "p_statuses": [],
            },
            [
                {
                    "driver_id": 2,
                    "driver_name": "Jane Doe",
                    "distance": 12,
                    "trip_revenue": "300.10",
                    "status": "completed",
                },
                {
                    "driver_id": 2,
                    "driver_name": "Jane Doe",
                    "distance": None,
                    "trip_revenue": None,
                    "status": "completed",
                },
            ],
        )

        self.assertIn("Grouping: By Driver", metadata["filter_summary"])
        self.assertIn("Drivers: Jane Doe", metadata["filter_summary"])
        self.assertIn("Destinations: Cavite", metadata["filter_summary"])
        self.assertEqual(metadata["total_trips"], 2)
        self.assertEqual(metadata["total_distance"], Decimal("12"))
        self.assertEqual(metadata["total_revenue"], Decimal("300.10"))
        self.assertEqual(
            metadata["average_revenue_per_trip"], Decimal("300.10")
        )

    def test_report_api_rejects_bad_dates_and_non_numeric_ids(self):
        for query in (
            "?date_from=2026-02-01&date_to=2026-01-01",
            "?driver_id=invalid",
            "?report_type=unknown",
        ):
            with self.subTest(query=query), patch.object(
                web_app, "_dispatch_rpc"
            ) as rpc:
                response = self.client.get(f"/api/admin/trip-reports{query}")
                self.assertEqual(response.status_code, 400)
                rpc.assert_not_called()

    def test_report_api_limits_total_selected_filter_values(self):
        query = "&".join(
            [*(f"origin=O{index}" for index in range(51)),
             *(f"destination=D{index}" for index in range(50))]
        )
        with patch.object(web_app, "_dispatch_rpc") as rpc:
            response = self.client.get(f"/api/admin/trip-reports?{query}")

        self.assertEqual(response.status_code, 400)
        self.assertIn("100 values", response.get_json()["error"])
        rpc.assert_not_called()

    def test_report_exports_retrieve_all_pages_and_match_xlsx_records(self):
        trips = [
            {
                "id": index + 1,
                "trip_count": index + 1,
                "shipment_date": "2026-01-05",
                "ism_no": f"ISM-{index + 1}",
                "driver_name": "Report Driver",
                "truck_plate": "ABC-123",
                "truck_id": 1,
                "trailer_id": 2,
                "trailer_plate": "TRL-123",
                "origin": "Manila",
                "destination": "Cavite",
                "trip_revenue": "1847.00",
                "route_number": 3,
                "route_rate": "1847.00",
                "distance": 50,
                "status": "completed",
            }
            for index in range(100)
        ]
        second_page = {
            "records": [{**trips[0], "id": 101, "trip_count": 101, "ism_no": "ISM-101"}],
            "total": 101,
            "summary": {"total_trips": 101, "total_distance": 5050, "distance_trip_count": 101},
        }
        with patch.object(
            web_app,
            "_dispatch_rpc",
            side_effect=[
                {
                    "records": trips,
                    "total": 101,
                    "summary": second_page["summary"],
                },
                second_page,
            ],
        ) as rpc:
            response = self.client.get(
                "/api/admin/trip-reports/excel?report_type=truck&date_from=2026-01-01"
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.mimetype,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        self.assertIn("Trip_Report_2026-01-01.xlsx", response.headers["Content-Disposition"])
        self.assertEqual(rpc.call_count, 2)
        workbook = load_workbook(BytesIO(response.data), data_only=True)
        assert_excel_report_branding(self, workbook)
        self.assertEqual(
            workbook.sheetnames,
            [
                "Overall Summary", "Route Summaries", "Route Details",
                "Driver - Report Driver", "All Trips", "By Origin",
                "By Destination", "By Truck", "By Trailer", "Summary Per Driver",
            ],
        )
        sheet = workbook["All Trips"]
        self.assertEqual(sheet["A11"].value, "Trip Count")
        self.assertEqual(sheet["B11"].value, "Trip Date")
        self.assertEqual(sheet["A12"].value, 1)
        self.assertEqual(sheet["A112"].value, 101)
        self.assertEqual(sheet["H12"].value.strftime("%Y-%m-%d"), "2026-01-05")
        self.assertEqual(sheet["H112"].value.strftime("%Y-%m-%d"), "2026-01-05")
        self.assertEqual(sheet["B5"].value, 101)
        self.assertIsNone(sheet["B6"].value)
        self.assertIsNone(sheet["B7"].value)
        self.assertEqual(sheet.freeze_panes, "A12")
        self.assertEqual(len(workbook["Driver - Report Driver"].tables), 2)
        self.assertEqual(len(workbook["By Truck"].tables), 1)
        self.assertEqual(len(workbook["By Trailer"].tables), 1)
        driver_sheet = workbook["Driver - Report Driver"]
        self.assertEqual(driver_sheet["A5"].value, "Report Driver | Total Trips: 101")
        self.assertEqual(driver_sheet["A7"].value, "Route")
        self.assertEqual(driver_sheet["B7"].value, "Origin")
        self.assertEqual(driver_sheet["C7"].value, "Destination")
        self.assertEqual(driver_sheet["D7"].value, "Trip Count")
        self.assertEqual(driver_sheet["E7"].value, "Trip Date")
        self.assertEqual(driver_sheet["L7"].value, "Time Out")
        self.assertEqual(driver_sheet["A8"].value, "Route 3")
        self.assertEqual(driver_sheet["B8"].value, "Manila")
        self.assertEqual(driver_sheet["C8"].value, "Cavite")
        self.assertEqual(driver_sheet["D8"].value, 1)
        self.assertEqual(driver_sheet["I8"].value.strftime("%Y-%m-%d"), "2026-01-05")
        self.assertEqual(driver_sheet.page_setup.orientation, "landscape")
        self.assertEqual(str(driver_sheet.page_setup.paperSize), driver_sheet.PAPERSIZE_A4)
        self.assertEqual(driver_sheet.page_setup.fitToWidth, 1)
        self.assertEqual(driver_sheet.page_setup.fitToHeight, 0)
        self.assertLessEqual(driver_sheet.page_margins.left, 0.25)
        movement_title_row = next(
            row for row in range(1, driver_sheet.max_row + 1)
            if driver_sheet.cell(row=row, column=1).value == "Movement Summary"
        )
        self.assertEqual(driver_sheet.cell(row=movement_title_row + 2, column=1).value, "Route 3")
        self.assertEqual(driver_sheet.cell(row=movement_title_row + 2, column=2).value, "Manila")
        self.assertEqual(driver_sheet.cell(row=movement_title_row + 2, column=3).value, "Cavite")
        self.assertEqual(driver_sheet.cell(row=movement_title_row + 2, column=4).value, 101)
        self.assertEqual(driver_sheet.freeze_panes, "A8")

    def test_report_export_fetches_all_pages_beyond_ten_thousand_rows(self):
        total = 10_001

        def report_page(function_name, params):
            self.assertEqual(function_name, "admin_trip_report_page")
            page_number = params["p_page"]
            first_id = (page_number - 1) * 100 + 1
            last_id = min(first_id + 100, total + 1)
            return {
                "records": [{"id": trip_id} for trip_id in range(first_id, last_id)],
                "total": total,
                "summary": {"total_trips": total},
            }

        with patch.object(web_app, "_dispatch_rpc", side_effect=report_page) as rpc:
            records, _ = web_app._trip_report_all_records({
                "p_report_type": "all",
            })

        self.assertEqual(len(records), total)
        self.assertEqual(records[0]["id"], 1)
        self.assertEqual(records[-1]["id"], total)
        self.assertEqual(rpc.call_count, 101)

    def test_report_pdf_is_a_real_paginated_pdf(self):
        records = [
            {
                "id": index + 1,
                "shipment_date": "2026-01-05",
                "ism_no": f"ISM-{index + 1}",
                "driver_id": 1 if index < 75 else 2,
                "driver_name": "Report Driver A" if index < 75 else "Report Driver B",
                "truck_plate": "ABC-123",
                "trailer_plate": "TRL-123",
                "trip_revenue": "1847.00",
                "origin": "Manila",
                "destination": "Cavite",
                "route_number": 3,
                "route_rate": 1847,
                "distance": 50,
                "status": "completed",
            }
            for index in range(150)
        ]
        page = {
            "records": records[:100],
            "total": 150,
            "summary": {"total_trips": 150, "total_distance": 7500, "distance_trip_count": 150},
        }
        with patch.object(
            web_app,
            "_dispatch_rpc",
            side_effect=[page, {**page, "records": records[100:]}],
        ) as rpc:
            response = self.client.get(
                "/api/admin/trip-reports/pdf?report_type=truck&date_from=2026-01-01"
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "application/pdf")
        self.assertIn("Trip_Report_2026-01-01_By_Truck.pdf", response.headers["Content-Disposition"])
        self.assertTrue(response.data.startswith(b"%PDF-"))
        self.assertGreater(response.data.count(b"/Type /Page"), 1)
        self.assertEqual(rpc.call_count, 2)

    def test_empty_report_does_not_generate_file(self):
        with patch.object(
            web_app,
            "_dispatch_rpc",
            return_value={"records": [], "total": 0, "summary": {"total_trips": 0}},
        ):
            response = self.client.get("/api/admin/trip-reports/pdf")

        self.assertEqual(response.status_code, 422)
        self.assertIn("No trips match", response.get_json()["error"])

    def test_trip_report_migration_enforces_admin_and_server_side_filters(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..", "Sql snippets",
            "supabase_trip_reports_migration.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()
        self.assertIn("security definer", migration)
        self.assertIn("if auth.uid() is null or not public.dispatch_is_admin()", migration)
        self.assertIn("p_driver_ids", migration)
        self.assertIn("p_truck_ids", migration)
        self.assertIn("p_trailer_ids", migration)
        self.assertIn("p_origins", migration)
        self.assertIn("p_destinations", migration)
        self.assertIn("p_routes", migration)
        self.assertIn("p_statuses", migration)
        self.assertIn("'trailers'", migration)
        self.assertIn("public.revenue_adjustments", migration)
        self.assertIn("'trip_revenue', record.trip_revenue", migration)
        self.assertIn("is_revenue_eligible", migration)
        self.assertIn("'trip_fuel', record.trip_fuel", migration)
        self.assertIn("grant execute", migration)

    def test_trip_report_controls_include_preview_pdf_and_excel(self):
        app_js_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "app.js"
        )
        with open(app_js_path, encoding="utf-8") as app_js_file:
            app_js = app_js_file.read()
        for action in (
            "trip-report-apply",
            "trip-report-generate-pdf",
            "trip-report-excel",
            "trip-report-print",
        ):
            self.assertIn(f'data-action="{action}"', app_js)
        self.assertIn("/api/admin/trip-reports/${action}", app_js)
        self.assertIn("/api/admin/trip-duplicates", app_js)
        self.assertIn('data-trip-duplicate-keep="${escapeHtml(group.key)}"', app_js)
        self.assertIn("identity = label.toLocaleLowerCase();", app_js)
        self.assertIn("Choose the trip to keep before deleting any other match.", app_js)
        self.assertIn('class="trip-report-dropdown"', app_js)
        self.assertIn('type="checkbox" data-trip-report-filter="${key}"', app_js)
        self.assertIn('tripReportFilterSelect("trailer_ids", "Trailers"', app_js)
        self.assertIn("tripReportGroupedTables(report.records, report.report_type)", app_js)
        self.assertNotIn("tripReportLetterhead", app_js)
        self.assertNotIn('/static/report-logo.png', app_js)
        self.assertIn("Export to Excel (.xlsx)", app_js)
        self.assertIn("Export to PDF (.pdf)", app_js)
        self.assertIn("Generating Excel…", app_js)
        self.assertNotIn("<select multiple size=", app_js)
        report_markup = app_js.split("function renderTripReports()", 1)[1].split(
            "function openTripRecordDetails", 1
        )[0]
        trip_records_markup = app_js.split("function renderTripRecords()", 1)[1].split(
            "function openTripRecordDetails", 1
        )[0]
        self.assertIn('class="trip-report-filter-disclosure"', report_markup)
        self.assertIn('class="trip-report-filter-summary"', report_markup)
        self.assertNotIn('class="trip-report-panel"', trip_records_markup)
        self.assertIn("state.tripReport.filters_open = event.target.open;", app_js)
        self.assertIn("optionsAttempted", app_js)
        self.assertIn('error.message === "Not found"', app_js)
        self.assertIn("Stop the old server process", app_js)

    def test_filtered_excel_report_creates_a_separate_table_for_each_driver(self):
        from excel_report import build_filtered_trip_excel_report

        report = build_filtered_trip_excel_report(
            [
                {
                    "id": 21,
                    "trip_count": 3,
                    "driver_id": 2,
                    "driver_name": "Jane Doe",
                    "truck_id": 7,
                    "truck_plate": "TRK-7",
                    "trailer_id": 20,
                    "trailer_plate": "TRL-22",
                    "origin": "Manila",
                    "destination": "Cavite",
                    "trip_date": "2026-01-01",
                    "distance": 10,
                    "trip_revenue": "100.10",
                    "status": "completed",
                },
                {
                    "id": 20,
                    "trip_count": 2,
                    "driver_id": 1,
                    "driver_name": "John Doe",
                    "truck_id": 8,
                    "truck_plate": "TRK-8",
                    "trailer_id": 21,
                    "trailer_plate": "TRL-11",
                    "origin": "Davao",
                    "destination": "Manila",
                    "trip_date": "2026-01-02",
                    "distance": 20,
                    "trip_revenue": "200.00",
                    "status": "completed",
                },
                {
                    "id": 22,
                    "trip_count": 1,
                    "driver_id": 1,
                    "driver_name": "John Doe",
                    "truck_id": 8,
                    "truck_plate": "TRK-8",
                    "trailer_id": 21,
                    "trailer_plate": "TRL-11",
                    "origin": "Davao",
                    "destination": "Manila",
                    "trip_date": "2026-01-03",
                    "distance": 30,
                    "trip_revenue": None,
                    "status": "completed",
                },
            ],
            {
                "title": "Trips by Route",
                "generated_at": "2026-01-01",
                "filter_summary": "Routes: 3",
                "total_trips": 3,
                "total_distance": 20,
            },
        )

        workbook = load_workbook(report, data_only=True)
        self.assertEqual(
            workbook.sheetnames,
            [
                "Overall Summary", "Route Summaries", "Route Details",
                "Driver - Jane Doe", "Driver - John Doe", "All Trips", "By Origin",
                "By Destination", "By Truck", "By Trailer", "Summary Per Driver",
            ],
        )
        jane_sheet = workbook["Driver - Jane Doe"]
        john_sheet = workbook["Driver - John Doe"]
        self.assertEqual(len(jane_sheet.tables), 2)
        self.assertEqual(len(john_sheet.tables), 2)
        self.assertEqual(jane_sheet["A5"].value, "Jane Doe | Total Trips: 1")
        self.assertEqual(jane_sheet["A7"].value, "Route")
        self.assertEqual(jane_sheet["B7"].value, "Origin")
        self.assertEqual(jane_sheet["C7"].value, "Destination")
        self.assertEqual(jane_sheet["D7"].value, "Trip Count")
        self.assertEqual(jane_sheet["E7"].value, "Trip Date")
        self.assertEqual(jane_sheet["A8"].value, "Route —")
        self.assertEqual(jane_sheet["B8"].value, "Manila")
        self.assertEqual(jane_sheet["C8"].value, "Cavite")
        self.assertEqual(jane_sheet["D8"].value, 3)
        self.assertEqual(jane_sheet["E8"].value.strftime("%Y-%m-%d"), "2026-01-01")
        jane_summary_row = next(
            row for row in range(1, jane_sheet.max_row + 1)
            if jane_sheet.cell(row=row, column=1).value == "Movement Summary"
        )
        self.assertGreater(jane_summary_row, 8)
        self.assertEqual(jane_sheet.cell(row=jane_summary_row + 2, column=1).value, "Route —")
        self.assertEqual(jane_sheet.cell(row=jane_summary_row + 2, column=2).value, "Manila")
        self.assertEqual(jane_sheet.cell(row=jane_summary_row + 2, column=3).value, "Cavite")
        self.assertEqual(jane_sheet.cell(row=jane_summary_row + 2, column=4).value, 1)
        self.assertEqual(john_sheet["A5"].value, "John Doe | Total Trips: 2")
        self.assertEqual(john_sheet["A8"].value, "Route —")
        self.assertEqual(john_sheet["D8"].value, 1)
        self.assertEqual(john_sheet["E8"].value.strftime("%Y-%m-%d"), "2026-01-03")
        self.assertEqual(john_sheet["D9"].value, 2)
        self.assertEqual(john_sheet["E9"].value.strftime("%Y-%m-%d"), "2026-01-02")
        self.assertEqual(len(workbook["By Origin"].tables), 2)
        self.assertEqual(len(workbook["By Destination"].tables), 2)
        self.assertEqual(len(workbook["By Truck"].tables), 2)
        self.assertEqual(len(workbook["By Trailer"].tables), 2)
        all_trips = workbook["All Trips"]
        self.assertEqual(
            [all_trips.cell(row=row, column=1).value for row in range(12, 15)],
            [1, 2, 3],
        )
        self.assertEqual(
            [john_sheet.cell(row=row, column=4).value for row in (8, 9)],
            [
                all_trips.cell(row=row, column=1).value
                for row in range(12, 15)
                if all_trips.cell(row=row, column=3).value == "John Doe"
            ],
        )
        route_summary = workbook["Route Summaries"]
        self.assertEqual(route_summary["A6"].value, "Route —")
        self.assertEqual(route_summary["E6"].value, 2)
        self.assertEqual(route_summary["A7"].value, "Route —")
        self.assertEqual(route_summary["E7"].value, 1)
        self.assertEqual(workbook["Overall Summary"]["B5"].value, 3)
        self.assertEqual(workbook["Overall Summary"]["B6"].value, 2)
        self.assertEqual(workbook["Overall Summary"]["B7"].value, 2)
        overall_summary = workbook["Overall Summary"]
        self.assertEqual(
            [overall_summary.cell(row=12, column=column).value for column in range(1, 5)],
            ["Route", "Origin", "Destination", "Total Trips"],
        )
        self.assertEqual(overall_summary["B13"].value, "Davao")
        self.assertEqual(overall_summary["C13"].value, "Manila")
        route_details = workbook["Route Details"]
        self.assertEqual(route_details["A5"].value, "Route")
        self.assertEqual(route_details["B5"].value, "Origin")
        self.assertEqual(route_details["C5"].value, "Destination")
        self.assertEqual(route_details["D5"].value, "Trip Count")
        self.assertEqual(len(route_details.tables), 1)
        route_detail_headers = [
            route_details.cell(row=5, column=column).value
            for column in range(4, route_details.max_column + 1)
        ]
        self.assertEqual(route_details.max_row, 8)
        self.assertEqual(
            [route_details.cell(row=row, column=1).value for row in range(6, 9)],
            ["Route —", "Route —", "Route —"],
        )
        self.assertNotIn("Trip ID", route_detail_headers)
        self.assertNotIn("Origin", route_detail_headers)
        self.assertNotIn("Destination", route_detail_headers)
        driver_report_headers = [
            workbook["Driver - Jane Doe"].cell(row=7, column=column).value
            for column in range(1, workbook["Driver - Jane Doe"].max_column + 1)
        ]
        self.assertNotIn("Trip ID", driver_report_headers)
        self.assertEqual(driver_report_headers[:3], ["Route", "Origin", "Destination"])
        self.assertNotIn("Origin", driver_report_headers[3:])
        self.assertNotIn("Destination", driver_report_headers[3:])
        for removed_header in (
            "Starting Odometer", "Ending Odometer", "Total Distance",
            "Trip Fuel", "Notes", "Gross Trip Revenue",
        ):
            self.assertNotIn(removed_header, route_detail_headers)
        all_report_values = {
            str(cell.value)
            for worksheet in workbook.worksheets
            for row in worksheet.iter_rows()
            for cell in row
            if cell.value is not None
        }
        for removed_header in (
            "Starting Odometer", "Ending Odometer", "Total Distance",
            "Trip Fuel", "Notes", "Gross Trip Revenue",
        ):
            self.assertNotIn(removed_header, all_report_values)
        self.assertFalse(any(
            value.startswith("Route ") and "Revenue:" in value
            for value in all_report_values
        ))
        for worksheet in workbook.worksheets:
            self.assertEqual(worksheet.page_setup.orientation, "landscape")
            self.assertEqual(worksheet.page_setup.fitToWidth, 1)
            self.assertEqual(worksheet.page_setup.fitToHeight, 0)

    def test_driver_report_groups_trips_by_normalized_name_not_driver_id(self):
        from trip_report_utils import group_trip_records

        groups = group_trip_records(
            [
                {"id": 1, "driver_id": 2, "driver_name": "Jane Doe"},
                {"id": 2, "driver_id": 9, "driver_name": "  JANE   DOE  "},
                {"id": 3, "driver_id": 4, "driver_name": "John Doe"},
            ],
            "driver",
        )

        self.assertEqual(
            [(label, [trip["id"] for trip in trips]) for label, trips in groups],
            [("Jane Doe", [1, 2]), ("John Doe", [3])],
        )

    def test_completed_route_groups_deduplicate_records_and_keep_directions_separate(self):
        from trip_report_utils import (
            completed_trip_records,
            group_trip_records_by_route,
        )

        trips = [
            {
                "id": 1, "status": "completed", "route_number": 4,
                "origin": "Davao", "destination": "GenSan",
            },
            {
                "id": 1, "status": "completed", "route_number": 4,
                "origin": "Davao", "destination": "GenSan",
            },
            {
                "id": 2, "status": "completed", "route_number": 4,
                "origin": "GenSan", "destination": "Davao",
            },
            {
                "id": 3, "status": "awaiting_arrival", "route_number": 4,
                "origin": "Davao", "destination": "GenSan",
            },
            {
                "id": 4, "status": "cancelled", "route_number": 4,
                "origin": "Davao", "destination": "GenSan",
            },
        ]

        completed = completed_trip_records(trips)
        route_groups = group_trip_records_by_route(completed)

        self.assertEqual([trip["id"] for trip in completed], [1, 2])
        self.assertEqual(len(route_groups), 2)
        self.assertEqual(
            {(route["origin"], route["destination"], len(route["trips"]))
             for route in route_groups},
            {("Davao", "GenSan", 1), ("GenSan", "Davao", 1)},
        )


class LoadCatalogIntegrationTests(unittest.TestCase):
    def test_load_catalog_import_includes_coke_237ml_and_1liter(self):
        import_path = os.path.join(
            os.path.dirname(__file__), "..", "supabase_load_catalog_import.sql"
        )
        with open(import_path, encoding="utf-8") as import_file:
            catalog_import = import_file.read()

        self.assertIn("('COCA-COLA 237 ML', 'COKE', '237ml/24', 24)", catalog_import)
        self.assertIn("('COCA-COLA 1 LITER', 'COKE', '1000ml/12', 12)", catalog_import)
        self.assertIn(
            "('COCA-COLA 1 LITER', 'COKE KASALO', '1000ml/12', 12)",
            catalog_import,
        )
        self.assertIn(
            "('COCA-COLA 1 LITER', 'COKE TALL', '1000ml/12', 12)",
            catalog_import,
        )

    def test_load_catalog_route_uses_authenticated_dispatch_rpc(self):
        products = [{"id": 1, "section": "CAN", "brand": "COKE", "quantity": 24}]
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "_dispatch_rpc", return_value=products) as dispatch_rpc:
            response = web_app.app.test_client().get("/api/dispatch/load-catalog")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {"products": products})
        dispatch_rpc.assert_called_once_with("list_dispatch_load_catalog")

    def test_dispatch_create_sends_selected_catalog_products_to_atomic_rpc(self):
        payload = {
            "origin_location_id": "dav3",
            "destination_location_id": "dav4",
            "ism_no": "ISM-100",
            "truck_id": "12",
            "driver_id": "34",
            "trailer_id": "56",
            "load_type": "FULLS",
            "pallet_quantity": "8",
            "fuel_allocation": "36.5",
            "actual_fuel_expense": "2500",
            "departure_at": "2026-10-23T10:00",
            "trip_date": "2026-10-23",
            "load_items": [{"product_id": "7", "pallet_quantity": "3"}],
        }
        with web_app.app.test_request_context(
            "/api/dispatch/movements", method="POST", json=payload
        ), patch.object(web_app, "_dispatch_rpc", return_value="movement-id") as dispatch_rpc:
            response, status = web_app.dispatch_movements()

        self.assertEqual(status, 201)
        self.assertEqual(response.get_json(), {"id": "movement-id"})
        self.assertEqual(dispatch_rpc.call_args.args[0], "create_dispatch_movement_with_load")
        self.assertEqual(
            dispatch_rpc.call_args.args[1]["p_load_items"],
            [{"product_id": 7, "pallet_quantity": 3}],
        )
        self.assertEqual(dispatch_rpc.call_args.args[1]["p_fuel_allocation"], 36.5)
        self.assertEqual(dispatch_rpc.call_args.args[1]["p_actual_fuel_expense"], 2500)
        self.assertEqual(dispatch_rpc.call_args.args[1]["p_trip_date"], "2026-10-23")

    def test_dispatch_create_accepts_no_load_with_zero_pallets(self):
        payload = {
            "origin_location_id": "dav3",
            "destination_location_id": "dav4",
            "ism_no": "ISM-101",
            "truck_id": "12",
            "driver_id": "34",
            "trailer_id": "56",
            "load_type": "NO_LOAD",
            "pallet_quantity": "0",
            "departure_at": "2026-10-23T10:00",
            "trip_date": "2026-10-23",
            "load_items": [],
        }
        with web_app.app.test_request_context(
            "/api/dispatch/movements", method="POST", json=payload
        ), patch.object(web_app, "_dispatch_rpc", return_value="movement-id") as dispatch_rpc:
            response, status = web_app.dispatch_movements()

        self.assertEqual(status, 201)
        params = dispatch_rpc.call_args.args[1]
        self.assertEqual(params["p_load_type"], "NO_LOAD")
        self.assertEqual(params["p_pallet_quantity"], 0)
        self.assertEqual(params["p_load_items"], [])

    def test_dispatch_create_registers_trip_without_timestamps(self):
        payload = {
            "origin_location_id": "dav3",
            "destination_location_id": "dav4",
            "ism_no": "ISM-102",
            "truck_id": "12",
            "driver_id": "34",
            "trailer_id": "56",
            "load_type": "NO_LOAD",
            "pallet_quantity": "0",
            "trip_date": "2026-10-23",
            "load_items": [],
        }
        with web_app.app.test_request_context(
            "/api/dispatch/movements", method="POST", json=payload
        ), patch.object(web_app, "_dispatch_rpc", return_value="movement-id") as dispatch_rpc:
            response, status = web_app.dispatch_movements()

        self.assertEqual(status, 201)
        self.assertIsNone(dispatch_rpc.call_args.args[1]["p_departure_at"])
        self.assertEqual(dispatch_rpc.call_args.args[1]["p_trip_date"], "2026-10-23")

    def test_auto_trip_migration_registers_once_and_accepts_missing_times(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..",
            "Sql snippets", "supabase_dispatch_auto_trip_migration.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        self.assertIn("alter column departure_at drop not null", migration)
        self.assertIn("register_dispatch_movement_trip(movement_id)", migration)
        self.assertIn("dispatch_movement_id, created_by", migration)
        self.assertIn("if movement.canonical_trip_id is not null", migration)
        self.assertIn("for update", migration)
        self.assertIn("p_arrival_at is not null", migration)
        self.assertIn("arrival_at = p_arrival_at", migration)
        self.assertIn("revoke all on function public.finalize_dispatch_movement(uuid)", migration)

    def test_arrival_submission_accepts_missing_timestamp(self):
        movement_id = web_app.uuid.uuid4()
        with web_app.app.test_request_context(
            f"/api/dispatch/movements/{movement_id}/arrival",
            method="POST",
            json={"arrival_at": None, "arrival_fuel_expense": None},
        ), patch.object(web_app, "_dispatch_rpc") as dispatch_rpc:
            response = web_app.submit_dispatch_movement_arrival(movement_id)

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(dispatch_rpc.call_args.args[1]["p_arrival_at"])

    def test_manual_dispatch_finalize_endpoint_is_disabled(self):
        with web_app.app.app_context():
            response = web_app.finalize_dispatch_movement(web_app.uuid.uuid4())

        self.assertEqual(response[1], 410)
        self.assertIn("automatic trip registration", response[0].get_json()["error"].lower())

    def test_dispatch_create_rejects_products_for_no_load(self):
        payload = {
            "load_type": "NO_LOAD",
            "pallet_quantity": "0",
            "load_items": [{"product_id": "7", "pallet_quantity": "1"}],
        }
        with web_app.app.test_request_context(
            "/api/dispatch/movements", method="POST", json=payload
        ), patch.object(web_app, "_dispatch_rpc") as dispatch_rpc:
            response, status = web_app.dispatch_movements()

        self.assertEqual(status, 400)
        self.assertIn("Only FULLS", response.get_json()["error"])
        dispatch_rpc.assert_not_called()

    def test_no_load_migration_updates_constraints_and_creation_rpcs(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..", "supabase_dispatch_no_load_migration.sql"
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        self.assertIn("'FULLS', 'EMPTIES', 'NO_LOAD'", migration)
        self.assertIn("load_type = 'NO_LOAD' and pallet_quantity = 0", migration)
        self.assertIn("create or replace function public.create_dispatch_movement(", migration)
        self.assertIn("create or replace function public.create_dispatch_movement_with_load(", migration)
        self.assertIn("p_load_type in ('EMPTIES', 'NO_LOAD')", migration)

    def test_dispatch_create_rejects_duplicate_catalog_products(self):
        payload = {
            "load_items": [
                {"product_id": 7, "pallet_quantity": 1},
                {"product_id": 7, "pallet_quantity": 2},
            ],
        }
        with web_app.app.test_request_context(
            "/api/dispatch/movements", method="POST", json=payload
        ), patch.object(web_app, "_dispatch_rpc") as dispatch_rpc:
            response, status = web_app.dispatch_movements()

        self.assertEqual(status, 400)
        self.assertIn("listed once", response.get_json()["error"])
        dispatch_rpc.assert_not_called()

    def test_load_catalog_migration_connects_products_to_dispatch_movements(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..", "supabase_dispatch_load_catalog_migration.sql"
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        self.assertIn("add column if not exists load_items jsonb", migration)
        self.assertIn("create or replace function public.create_dispatch_movement_with_load", migration)
        self.assertIn("create or replace function public.list_dispatch_load_catalog", migration)
        self.assertIn("'load_items', coalesce(movement.load_items", migration)
        self.assertIn("'pallet_quantity', (item.value ->> 'pallet_quantity')::integer", migration)
        self.assertIn("per-product pallet_quantity", migration)

    def test_dispatch_finalization_saves_fuel_allocation_as_liters(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..", "supabase_location_dispatch_migration.sql"
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()
        finalization = migration.split(
            "create or replace function public.finalize_dispatch_movement", 1
        )[1]
        fuel_log_insert = finalization.split("insert into public.fuel_logs", 1)[1].split(
            ");", 1
        )[0]

        self.assertIn("vehicle_id, trip_id, fuel_type, quantity", fuel_log_insert)
        self.assertIn("movement.fuel_allocation", fuel_log_insert)
        self.assertIn("null,", fuel_log_insert)

    def test_missing_load_catalog_route_has_restart_guidance(self):
        app_js_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "app.js"
        )
        with open(app_js_path, encoding="utf-8") as app_js_file:
            app_js = app_js_file.read()

        catalog_loader = app_js.split(
            "async function loadDispatchLoadCatalog", 1
        )[1].split("function dispatchStatusLabel", 1)[0]
        self.assertIn('error.message === "Not found"', catalog_loader)
        self.assertIn("Restart or redeploy the Flask app", catalog_loader)

    def test_dispatch_departure_form_uses_seven_step_product_card_wizard(self):
        app_js_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "app.js"
        )
        with open(app_js_path, encoding="utf-8") as app_js_file:
            app_js = app_js_file.read()

        departure_form = app_js.split(
            "function dispatchDepartureForm()", 1
        )[1].split("function dispatchAdminSetup", 1)[0]
        catalog_markup = app_js.split(
            "function dispatchProductCatalogMarkup()", 1
        )[1].split("function renderDispatchLoadSelection", 1)[0]
        self.assertEqual(
            sum(f'data-step="{step}"' in departure_form for step in range(7)),
            7,
        )
        self.assertIn("dispatch-wizard-continue", app_js)
        self.assertIn("dispatch-wizard-back", app_js)
        self.assertIn("dispatch-wizard-review", departure_form)
        self.assertIn('data-dispatch-wizard-description>', departure_form)
        self.assertIn('form.querySelector("[data-dispatch-wizard-description]")', app_js)
        self.assertIn("function refreshDispatchCatalogStage(form)", app_js)
        self.assertNotIn('name="load_product_id"', departure_form)
        self.assertIn("dispatch-select-load-product", catalog_markup)
        self.assertIn("dispatch-adjust-load-product", catalog_markup)
        self.assertIn("loadCatalogSearch", catalog_markup)
        self.assertIn("loadCatalogSection", catalog_markup)
        self.assertIn("Selected pallet quantity", catalog_markup)
        self.assertIn('Number(selected.pallet_quantity) === 1 ? "pallet" : "pallets"', catalog_markup)
        self.assertIn('value="EMPTIES"', departure_form)
        self.assertIn('value="FULLS"', departure_form)
        self.assertIn('value="NO_LOAD"', departure_form)
        self.assertIn('type="number" min="${state.dispatch.departureLoadType === "NO_LOAD" ? "0" : "1"}"', departure_form)
        self.assertIn('record.load_type === "NO_LOAD" ? "No load"', app_js)


class PayrollCalculationTests(unittest.TestCase):
    def test_payroll_arrival_day_uses_arrival_timestamp_or_legacy_overnight_rule(self):
        from payroll import PayrollService

        timestamp_trip = {
            "shipment_date": "2026-12-30",
            "time_in": "08:00",
            "arrival_at": "2027-01-02T01:00:00+08:00",
        }
        legacy_overnight_trip = {
            "shipment_date": "2026-12-30",
            "time_out": "18:00",
            "time_in": "08:00",
        }
        self.assertEqual(PayrollService._arrival_day(timestamp_trip), "2027-01-02")
        self.assertEqual(PayrollService._arrival_day(legacy_overnight_trip), "2026-12-31")

    def build_payroll_pdf_paragraph_texts(
        self,
        report,
        trips,
        drivers,
        payroll_number=1,
        start_date="2026-10-01",
        end_date="2026-10-31",
    ):
        paragraph_texts = []
        original_paragraph = payroll_pdf_report.Paragraph

        def capture_paragraph(text, *args, **kwargs):
            if isinstance(text, str):
                paragraph_texts.append(text)
            return original_paragraph(text, *args, **kwargs)

        with patch.object(payroll_pdf_report, "Paragraph", side_effect=capture_paragraph):
            pdf = web_app.build_payroll_pdf_report(
                report,
                trips,
                drivers,
                start_date,
                end_date,
                {"driver_id": "", "ism_no": "", "origin": "", "destination": ""},
                payroll_number=payroll_number,
            )
        self.assertTrue(pdf.getvalue().startswith(b"%PDF-"))
        return paragraph_texts

    def test_cash_advance_form_keeps_required_fields_and_collapses_optional_details(self):
        app_js_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "app.js"
        )
        with open(app_js_path, encoding="utf-8") as app_js_file:
            app_js = app_js_file.read()
        form = app_js.split('id="cash-advance-form"', 1)[1].split("</form>", 1)[0]

        self.assertIn('name="driver_id" required', form)
        self.assertIn('name="advance_date" type="date"', form)
        self.assertIn('name="amount" type="number"', form)
        self.assertEqual(form.count("required"), 3)
        self.assertIn('<details class="cash-advance-optional">', form)
        self.assertIn('name="reference"', form)
        self.assertIn('name="remarks"', form)
        self.assertIn("Reference or note (optional)", form)
        self.assertIn('type="submit">Add advance</button>', form)

    def test_delete_cash_advance_removes_record_and_writes_audit_entry(self):
        client = FakeSupabaseClient()
        client.tables["cash_advances"] = [{
            "id": 1,
            "payroll_period_id": 10,
            "advance_date": "2026-10-15",
            "amount": "500.00",
        }]
        client.tables["payroll_periods"] = [{
            "id": 10,
            "start_date": "2026-10-01",
            "end_date": "2026-10-31",
            "status": "draft",
        }]
        client.tables["payroll_audit"] = []

        manager = FleetManager(client=client)
        deleted = manager.delete_cash_advance(1, "actor-1")

        self.assertEqual(deleted["id"], 1)
        self.assertEqual(client.tables["cash_advances"], [])
        audit = client.tables["payroll_audit"]
        self.assertEqual(len(audit), 1)
        self.assertEqual(audit[0]["action"], "cash_advance_deleted")

    def test_manifest_fields_are_extracted_from_reference_layout(self):
        text = """
        Shipment No. : GLL-4471
        Issuing Plant : GENSAN Distribution Center
        Rec. Plant : Davao Bottling Plant 2
        Fwd Agent : Good Luck Forwarding
        Vehicle Lic. No. : ABC 123
        Vehicle Type : 6-Wheeler
        Manifest Date : 2026-10-02
        Delivery Date : 2026-10-03
        Time In : 08:30
        Time Out : 16:10
        """
        fields = extract_manifest_fields(text)
        self.assertEqual(fields["manifest_number"], "GLL-4471")
        self.assertEqual(fields["origin"], "GENSAN")
        self.assertEqual(fields["destination"], "DAV2")
        self.assertEqual(fields["vehicle_plate"], "ABC 123")
        self.assertEqual(fields["manifest_date"], "2026-10-02")
        self.assertEqual(fields["time_in"], "08:30")
        self.assertEqual(fields["time_out"], "16:10")

    def test_manifest_warehouse_aliases_normalize_to_canonical_codes(self):
        self.assertEqual(canonical_warehouse_code("GENSAN Distribution Center"), "GENSAN")
        self.assertEqual(canonical_warehouse_code("Davao Bottling Plant 2"), "DAV2")
        self.assertEqual(canonical_warehouse_code("Davao Bottling Plant 1"), "DAV1")
        self.assertEqual(canonical_warehouse_code("PLAS Astorga"), "PLAS")
        self.assertIsNone(canonical_warehouse_code("UNKNOWN PLANT"))

    def test_payroll_reference_prefers_latest_reverse_route_and_filters_empty_drivers(self):
        from payroll import PayrollService

        drivers = [
            {"id": 1, "name": "Jane Doe"},
            {"id": 2, "name": "John Smith"},
            {"id": 3, "name": "Cancelled Driver"},
            {"id": 4, "name": "Incomplete Driver"},
            {"id": 5, "name": "No Trip Driver"},
        ]
        trip_rows = [
            {
                "id": 50,
                "driver_id": 1,
                "shipment_date": "2026-11-15",
                "origin": "Davao Bottling Plant 2",
                "destination": "GENSAN Distribution Center",
                "driver_allowance": "900.00",
            },
            {
                "id": 52,
                "driver_id": 1,
                "shipment_date": "2026-11-15",
                "time_out": "18:00",
                "origin": "DAV1",
                "destination": "PLAS",
                "driver_allowance": "200.00",
            },
            {
                "id": 4,
                "driver_id": 1,
                "shipment_date": "2026-11-14",
                "time_out": "11:00",
                "origin": "GENSAN",
                "destination": "DAV2",
            },
            {
                "id": 8,
                "driver_id": 1,
                "shipment_date": "2026-11-14",
                "time_out": "11:00",
                "ism_no": "ISM-REFERENCE",
                "origin": "GENSAN",
                "destination": "DAV2",
                "pallet_capacity": 46,
                "trip_classification": "long",
            },
            {
                "id": 20,
                "driver_id": 1,
                "shipment_date": "2026-11-14",
                "time_out": "18:00",
                "origin": "DAV1",
                "destination": "PLAS",
            },
            {
                "id": 30,
                "driver_id": 2,
                "shipment_date": "2026-11-14",
                "origin": "GENSAN",
                "destination": "DAV2",
            },
            {
                "id": 40,
                "driver_id": 1,
                "shipment_date": "2026-12-01",
                "origin": "GENSAN",
                "destination": "DAV2",
                "status": "cancelled",
            },
            {
                "id": 60,
                "driver_id": 3,
                "shipment_date": "2026-11-15",
                "origin": "DAV1",
                "destination": "PLAS",
                "driver_allowance": "200.00",
                "status": "cancelled",
            },
            {
                "id": 61,
                "driver_id": 4,
                "shipment_date": "2026-11-15",
                "origin": "DAV1",
                "destination": "PLAS",
                "driver_allowance": "200.00",
                "status": "incomplete",
            },
        ]
        manager = SimpleNamespace(
            client=Mock(),
            _execute=Mock(return_value=SimpleNamespace(data=[])),
            list_drivers=lambda: drivers,
            list_driver_pay_rates=lambda: [],
            list_trips=Mock(return_value=trip_rows),
        )
        service = PayrollService(manager)
        service._get_period = Mock(return_value=None)
        service._rows = Mock(return_value=[])

        report = service.report("2026-11-15", "2026-11-15")
        original = next(trip for trip in report["trips"] if trip["id"] == 50)

        self.assertEqual(original["reference_trip_id"], 8)
        self.assertEqual(original["reference_trip_date"], "2026-11-14")
        self.assertEqual(original["reference_trip_origin"], "GENSAN")
        self.assertEqual(original["reference_trip_destination"], "DAV2")
        self.assertEqual(original["reference_match_status"], "Reverse Route Matched")
        self.assertIsNone(original["reference_trip_note"])
        reference_only = next(
            trip for trip in report["trips"] if trip.get("reference_only")
        )
        self.assertEqual(reference_only["id"], 8)
        self.assertEqual(reference_only["payroll_date"], "2026-11-14")
        self.assertEqual(reference_only["issue"], "REFERENCE ONLY – NOT PAYABLE")
        self.assertFalse(reference_only["eligible"])
        later_trip = next(trip for trip in report["trips"] if trip["id"] == 52)
        self.assertIsNone(later_trip["reference_trip_id"])
        self.assertEqual([driver["driver_name"] for driver in report["drivers"]], ["Jane Doe"])
        self.assertEqual(report["drivers"][0]["total_trips"], 2)
        self.assertEqual(report["drivers"][0]["gross_pay"], "1100.00")

    def test_payroll_reference_uses_latest_preperiod_destination_match(self):
        from payroll import PayrollService

        trip_rows = [
            {
                "id": 50,
                "driver_id": 1,
                "driver_name": "Jane Doe",
                "shipment_date": "2026-11-15",
                "origin": "DAV2",
                "destination": "GENSAN",
                "driver_allowance": "900.00",
            },
            {
                "id": 5,
                "driver_id": 1,
                "shipment_date": "2026-11-12",
                "origin": "DAV1",
                "destination": "PLAS",
            },
            {
                "id": 8,
                "driver_id": 1,
                "shipment_date": "2026-11-14",
                "origin": "PLAS",
                "destination": "DAV1",
            },
            {
                "id": 6,
                "driver_id": 1,
                "shipment_date": "2026-11-13",
                "origin": "GENSAN",
                "destination": "DAV2",
            },
            {
                "id": 7,
                "driver_id": 1,
                "shipment_date": "2026-11-14",
                "origin": "PLAS",
                "destination": "DAV2",
            },
            {
                "id": 20,
                "driver_id": 1,
                "shipment_date": "2026-11-14",
                "origin": "GENSAN",
                "destination": "DAV2",
                "status": "invalid",
            },
            {
                "id": 30,
                "driver_id": 2,
                "shipment_date": "2026-11-14",
                "origin": "DAV1",
                "destination": "PLAS",
            },
            {
                "id": 90,
                "driver_id": 1,
                "shipment_date": "2026-12-01",
                "origin": "DAV1",
                "destination": "PLAS",
            },
        ]
        manager = SimpleNamespace(
            client=Mock(),
            _execute=Mock(return_value=SimpleNamespace(data=[])),
            list_drivers=lambda: [
                {"id": 1, "name": "Jane Doe"},
                {"id": 2, "name": "John Smith"},
            ],
            list_driver_pay_rates=lambda: [],
            list_trips=Mock(return_value=trip_rows),
        )
        service = PayrollService(manager)
        service._get_period = Mock(return_value=None)
        service._rows = Mock(return_value=[])

        report = service.report("2026-11-15", "2026-11-15")
        original = next(trip for trip in report["trips"] if trip["id"] == 50)

        self.assertEqual(original["reference_trip_id"], 7)
        self.assertEqual(original["reference_trip_origin"], "PLAS")
        self.assertEqual(original["reference_trip_destination"], "DAV2")
        self.assertEqual(original["reference_match_status"], "Reverse Route Matched")
        self.assertIsNone(original["reference_trip_note"])
        reference_only = next(
            trip for trip in report["trips"] if trip.get("reference_only")
        )
        self.assertEqual(reference_only["id"], 7)
        self.assertFalse(reference_only["eligible"])
        self.assertEqual(
            reference_only["issue"],
            "REFERENCE ONLY – NOT PAYABLE",
        )
        self.assertEqual([driver["driver_name"] for driver in report["drivers"]], ["Jane Doe"])

    def test_payroll_reference_reports_no_match_when_driver_has_no_history(self):
        from payroll import PayrollService

        service = PayrollService(SimpleNamespace(client=Mock(), _execute=Mock()))
        assignment = service._reference_assignment(
            {
                "id": 10,
                "shipment_date": "2026-11-15",
                "origin": "DAV2",
                "destination": "GENSAN",
            },
            "id:1",
            {
                "id:1": [{
                    "id": 11,
                    "shipment_date": "2026-11-14",
                    "origin": "GENSAN",
                    "destination": "PLAS",
                }],
            },
            period_date("2026-11-15", "Start date"),
        )

        self.assertIsNone(assignment["reference_trip_id"])
        self.assertEqual(
            assignment["reference_match_status"],
            "No Reference Trip Found",
        )
        self.assertIsNone(assignment["reference_trip_note"])

    def test_payroll_export_omits_drivers_without_eligible_period_trips(self):
        report = {
            "trips": [
                {"id": 1, "driver_id": 1, "driver_key": "id:1", "eligible": True},
                {
                    "id": 3,
                    "driver_id": 1,
                    "driver_key": "id:1",
                    "eligible": False,
                    "reference_only": True,
                    "issue": "REFERENCE ONLY – NOT PAYABLE",
                },
                {"id": 2, "driver_id": 2, "driver_key": "id:2", "eligible": False},
            ],
            "drivers": [
                {"driver_id": 1, "driver_key": "id:1", "driver_name": "Trip Driver"},
                {"driver_id": 2, "driver_key": "id:2", "driver_name": "No Trip Driver"},
            ],
        }

        trips, drivers, _ = web_app._payroll_export_data(
            report,
            {"driver_id": "", "ism_no": "", "origin": "", "destination": ""},
        )

        self.assertEqual([trip["id"] for trip in trips], [1, 3])
        self.assertEqual([driver["driver_name"] for driver in drivers], ["Trip Driver"])

    def test_payroll_finalization_skips_drivers_without_period_trips(self):
        migration_path = os.path.join(
            os.path.dirname(__file__),
            "..",
            "Sql snippets",
            "supabase_payroll_migration.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read().casefold()
        finalizer = migration.split(
            "create or replace function public.finalize_payroll_period", 1
        )[1]

        self.assertIn("having count(pi.id) > 0", finalizer)

    def test_truck_route_rates_match_directional_capacity_and_flag_missing_config(self):
        self.assertEqual(str(truck_route_rate("GENSAN", "DAV2", 36)), "11000.00")
        self.assertEqual(str(truck_route_rate("GENSAN", "DAV2", 46)), "14000.00")
        self.assertEqual(str(truck_route_rate("GENSAN", "DAV1", 36)), "12268.90")
        self.assertEqual(str(truck_route_rate("DAV1", "GENSAN", 36)), "12284.85")
        self.assertIsNone(truck_route_rate("DAV1", "DAV2", 36))
        self.assertEqual(str(truck_route_rate("PLAS", "DAV1", 46)), "2300.00")

    def test_route_trip_migration_seeds_all_routes_and_null_rate_exceptions(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..", "supabase_route_trip_rate_migration.sql"
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        self.assertTrue(all(f"({number}, '" in migration for number in range(1, 13)))
        self.assertEqual(migration.count("null::numeric"), 2)
        self.assertIn("on conflict (origin_code, destination_code)", migration)
        self.assertIn("on conflict (origin_code, destination_code, pallet_capacity)", migration)
        self.assertIn("hauling_rate drop not null", migration)
        self.assertIn("('DAV1', 'GENSAN', 36, 12284.85::numeric)", migration)
        self.assertIn("('GENSAN', 'DAV1', 36, 12268.90::numeric)", migration)
        self.assertIn("truck_route_rate numeric(12, 2)", migration)
        self.assertIn("trip_rate_review_required boolean not null default true", migration)

        update_path = os.path.join(
            os.path.dirname(__file__), "..",
            "supabase_directional_route_rate_update.sql",
        )
        with open(update_path, encoding="utf-8") as update_file:
            correction = update_file.read()
        self.assertIn("set hauling_rate = 12268.90", correction)
        self.assertIn("origin_code = 'GENSAN'", correction)
        self.assertIn("destination_code = 'DAV1'", correction)
        self.assertIn("pallet_capacity = 36", correction)

    def test_historical_route_backfill_matches_named_locations_and_known_capacity(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..",
            "Sql snippets",
            "supabase_trip_route_rate_backfill.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        self.assertIn("'GENSAN DISTRIBUTION CENTER'", migration)
        self.assertIn("'DAVAO BOTTLING PLANT 1'", migration)
        self.assertIn("'DAVAO BOTTLING PLANT 2'", migration)
        self.assertIn("'PLAS ASTORGA'", migration)
        self.assertIn("(24|36|46)", migration)
        self.assertIn("count(distinct capacity) = 1", migration)
        self.assertIn("configured_rate.pallet_capacity", migration)
        self.assertIn("trip.truck_route_rate is null", migration)
        self.assertIn("when resolved.rate_id is not null then false", migration)
        self.assertIn("MUA538's 36-pallet rated capacity", migration)
        self.assertIn("set pallet_capacity = trailer.pallet_capacity", migration)

    def test_trailer_plate_backfill_uses_exact_registered_plate_match(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..",
            "Sql snippets",
            "supabase_trip_trailer_plate_backfill.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        self.assertIn(
            "upper(btrim(trailer.plate_number)) = upper(btrim(trip.trailer_plate_no))",
            migration,
        )
        self.assertIn("trip.trailer_plate_no as source_trailer_plate", migration)
        self.assertIn("nullif(btrim(trip.trailer_plate_no), '') is not null", migration)
        self.assertNotIn(
            "coalesce(nullif(trip.trailer_plate_no, ''), trip.plate_no)",
            migration,
        )
        self.assertIn("stage.candidate_count = 1", migration)
        self.assertIn("trailer_review_required = false", migration)
        self.assertIn("'NO REGISTRY MATCH'", migration)

    def test_duplicate_trailer_plate_correction_restores_archived_assignment(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..",
            "Sql snippets",
            "supabase_trip_duplicate_plate_correction.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        self.assertIn("audit.previous_trailer_id", migration)
        self.assertIn("set trailer_id = candidate.previous_trailer_id", migration)
        self.assertIn(
            "trailer_review_required = candidate.previous_trailer_review_required",
            migration,
        )
        self.assertIn("restored_at = now()", migration)
        self.assertNotIn("set trailer_id = null", migration)
        self.assertLess(
            migration.index("create temporary table archived_trailer_assignments"),
            migration.index("update public.trips as trip"),
        )

    def test_truck_trailer_migration_preserves_trucks_and_flags_unknown_trailers(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..", "supabase_truck_trailer_migration.sql"
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        self.assertIn("create table if not exists public.trailers", migration)
        self.assertIn("references public.vehicles(id) on delete set null", migration)
        self.assertIn("set truck_id = vehicle_id", migration)
        self.assertIn("set trailer_review_required = true", migration)
        self.assertIn("legacy_vehicle_capacity_review", migration)
        self.assertIn("legacy_trip_rate_review", migration)
        self.assertIn("alter table public.vehicles drop column pallet_capacity", migration)
        self.assertIn("truck_route_rate = null", migration)
        self.assertIn("trip_rate_review_required = true", migration)
        self.assertIn("pallet_capacity integer check (pallet_capacity is null or pallet_capacity > 0)", migration)
        self.assertIn("on conflict (plate_number) do update", migration)
        for plate in (
            "MUB289", "MUA508", "MUA518", "MUA528", "MUA548", "MUA941",
            "MUB106", "MUB109", "MUB482", "MUA538", "MUA551", "MUA973",
            "MUB116", "MUB263", "MUB282", "MUB285", "TEMP120108",
        ):
            self.assertIn(f"('{plate}',", migration)

    def test_payroll_migration_locks_trips_without_hash_functions(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..", "supabase_payroll_migration.sql"
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        self.assertIn("pg_advisory_xact_lock(item_row.trip_id)", migration)
        self.assertNotIn("hashtextext", migration)

    def test_dispatch_api_uses_authenticated_database_pagination(self):
        movements = [{
            "id": "11111111-1111-4111-8111-111111111111",
            "ism_no": None,
            "status": "awaiting_arrival",
        }]
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True, "TEST_AUTH_ROLE": "dispatcher"},
        ), patch.object(web_app, "_dispatch_rpc", return_value={
            "total": 1, "movements": movements,
        }) as dispatch_rpc:
            response = web_app.app.test_client().get(
                "/api/dispatch/movements?queue=arrivals&page=2&page_size=10&search=truck"
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["movements"], movements)
        self.assertEqual(response.json["total"], 1)
        dispatch_rpc.assert_called_once_with(
            "list_dispatch_movements_page_with_load_items",
            {
                "p_queue": "arrivals",
                "p_page": 2,
                "p_page_size": 10,
                "p_search": "truck",
            },
        )

    def test_dispatch_client_uses_bounded_postgrest_timeout(self):
        request_client = SimpleNamespace(
            options=SimpleNamespace(headers={}),
            postgrest=SimpleNamespace(auth=Mock()),
            auth=SimpleNamespace(close=Mock()),
        )
        request_client.postgrest.session = SimpleNamespace(close=Mock())
        with patch.object(web_app, "_supabase_setting", side_effect={
            "SUPABASE_URL": "https://example.supabase.co",
            "SUPABASE_ANON_KEY": "test-anon-key",
        }.get), patch.object(
            web_app, "_supabase_project_url", return_value="https://example.supabase.co"
        ), patch.object(web_app, "create_client", return_value=request_client) as create:
            with web_app.app.test_request_context("/api/dispatch/movements"):
                web_app.g.dispatch_access_token = "user-access-token"
                result = web_app.get_dispatch_client()

        self.assertIs(result, request_client)
        self.assertEqual(create.call_args.kwargs["options"].postgrest_client_timeout, 15)
        request_client.postgrest.auth.assert_called_once_with("user-access-token")

    def test_dispatch_rpc_reports_specific_database_failures(self):
        class DispatchDatabaseError(Exception):
            def __init__(self, code, message, status=None):
                super().__init__(message)
                self.code = code
                self.message = message
                self.status = status

        with patch.object(
            web_app,
            "get_dispatch_client",
            side_effect=DispatchDatabaseError("PGRST202", "function is missing"),
        ):
            with self.assertRaisesRegex(
                FleetManagementError,
                "function.*is missing.*latest location-dispatch migration",
            ):
                web_app._dispatch_rpc("list_dispatch_movements_page")

        with patch.object(
            web_app,
            "get_dispatch_client",
            side_effect=DispatchDatabaseError("PGRST202", "function is missing"),
        ):
            with self.assertRaisesRegex(
                FleetManagementError,
                "function.*is missing.*supabase_trip_records_migration.sql",
            ):
                web_app._dispatch_rpc("admin_trip_records_page")

        with patch.object(
            web_app,
            "get_dispatch_client",
            side_effect=DispatchDatabaseError("42501", "permission denied"),
        ):
            with self.assertRaisesRegex(FleetManagementError, "permission denied.*42501"):
                web_app._dispatch_rpc("list_dispatch_locations")

        with patch.object(
            web_app,
            "get_dispatch_client",
            side_effect=DispatchDatabaseError("XX000", "specific database failure"),
        ):
            with self.assertRaisesRegex(FleetManagementError, "specific database failure"):
                web_app._dispatch_rpc("list_dispatch_locations")

        duplicate_ism_error = DispatchDatabaseError(
            "23505",
            'duplicate key value violates unique constraint "dispatch_movements_ism_unique"',
        )
        with patch.object(web_app, "get_dispatch_client", side_effect=duplicate_ism_error):
            with self.assertRaisesRegex(
                FleetManagementError,
                "ISM number is already assigned to a movement",
            ):
                web_app._dispatch_rpc("create_dispatch_movement_with_load")

    def test_dispatchers_cannot_create_legacy_financial_trip_rows(self):
        with web_app.app.test_request_context("/api/trips", method="POST"):
            web_app.g.current_user = {"role": "dispatcher"}
            response, status = web_app._authorize_dispatcher_request()

        self.assertEqual(status, 403)
        self.assertIn("Departure", response.get_json()["error"])

    def test_dispatch_migration_never_grants_direct_ism_column_access(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..", "supabase_location_dispatch_migration.sql"
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        create_movement = migration.split(
            "create or replace function public.create_dispatch_movement", 1
        )[1].split("create or replace function public.list_dispatch_movements_page", 1)[0]
        self.assertIn("select count(*)", create_movement)
        self.assertIn(") <> 2 then", create_movement)
        self.assertNotIn("group by true", create_movement)

        grant_block = migration.split(
            "grant select (", 1
        )[1].split(") on public.dispatch_movements", 1)[0]
        self.assertNotIn("ism_no", grant_block)
        self.assertIn(
            "movement.arrival_verified_by = auth.uid()",
            migration,
        )
        self.assertIn(
            "revoke all on public.dispatch_movements from anon, authenticated",
            migration,
        )
        listing = migration.split(
            "create or replace function public.list_dispatch_movements()", 1
        )[1].split("create or replace function public.create_dispatch_movement", 1)[0]
        self.assertIn(
            "or movement.arrival_verified_by = auth.uid()\n"
            "            then movement.arrival_manifest_path",
            listing,
        )
        storage_read = migration.split(
            "create policy dispatch_movement_documents_read", 1
        )[1].split(
            "drop policy if exists dispatch_movement_documents_scope_guard", 1
        )[0]
        self.assertIn("or movement.arrival_verified_by = auth.uid()", storage_read)
        self.assertNotIn(
            "or public.dispatch_has_location(movement.destination_location_id, 'view')",
            storage_read,
        )

    def test_dispatcher_add_trip_path_renders_location_workflow(self):
        app_js_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "app.js"
        )
        index_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "index.html"
        )
        with open(app_js_path, encoding="utf-8") as app_js_file:
            app_js = app_js_file.read()
        with open(index_path, encoding="utf-8") as index_file:
            index_html = index_file.read()

        self.assertIn('if (isDedicatedAddTripPage) {\n    state.page = "trips";', app_js)
        self.assertIn(
            "if (isDedicatedAddTripPage && !isDispatcher) {",
            app_js,
        )
        self.assertIn('if (page === "trips") return renderDispatchWorkflow();', app_js)
        self.assertIn('tailwind.generated.css?v=driver-route-summary-4', index_html)
        self.assertIn('app.js?v=trip-record-admin-edit-4', index_html)
        self.assertIn("dispatch-historical-records", app_js)
        self.assertIn("Scroll horizontally to review all trip fields.", app_js)
        self.assertIn("function dispatchCompletedMovementListItem(movement)", app_js)
        self.assertIn('<details class="dispatch-completed-item">', app_js)
        self.assertIn("pageRows.map(dispatchCompletedMovementListItem)", app_js)
        self.assertIn('const ism = canViewDispatchIsm(movement, "completed")', app_js)
        admin_setup = app_js.split("function dispatchAdminSetup() {", 1)[1].split(
            "function renderDispatchWorkflow()", 1
        )[0]
        self.assertIn('<details class="panel dispatch-admin-setup">', admin_setup)
        self.assertIn('<summary class="dispatch-admin-summary">', admin_setup)
        self.assertIn('<div class="dispatch-admin-forms">', admin_setup)
        self.assertNotIn("<details class=\"panel dispatch-admin-setup\" open>", admin_setup)
        self.assertIn("window.setTimeout(() => controller.abort(), 20000)", app_js)
        self.assertIn("The dispatch service did not respond within 20 seconds.", app_js)
        render_workflow = app_js.split("function renderDispatchWorkflow() {", 1)[1].split(
            "function dispatchStatusLabel", 1
        )[0]
        self.assertLess(
            render_workflow.index("if (state.dispatch.error && !state.dispatch.loaded)"),
            render_workflow.index("if (!state.dispatch.loaded && !state.dispatch.loading)"),
        )
        self.assertIn(
            "updateDispatchDepartureAvailability(form);",
            app_js.split("function refreshDispatchDestinations", 1)[1].split(
                "function validateDispatchPalletQuantity", 1
            )[0],
        )

    def test_dispatcher_dashboard_uses_limited_authorized_queues_and_masks_ism(self):
        app_js_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "app.js"
        )
        with open(app_js_path, encoding="utf-8") as app_js_file:
            app_js = app_js_file.read()

        dashboard_loader = app_js.split(
            "async function loadDispatcherDashboard", 1
        )[1].split("function renderDispatcherDashboard", 1)[0]
        movement_card = app_js.split(
            "function dispatchMovementCard", 1
        )[1].split("function dispatchDepartureForm", 1)[0]
        self.assertIn(
            "/api/dispatch/movements?queue=arrivals&page=1&page_size=5",
            dashboard_loader,
        )
        self.assertIn(
            "/api/dispatch/movements?queue=departures&page=1&page_size=5",
            dashboard_loader,
        )
        self.assertIn('api("/api/dispatch/locations"', dashboard_loader)
        self.assertIn("canViewIsm && movement.ism_no", movement_card)
        self.assertIn("movement.arrival_verified_at", movement_card)
        self.assertIn("Record Arrival for Review", movement_card)
        self.assertIn("movement.departure_document_ready", movement_card)
        self.assertIn("Upload the missing departure manifest", movement_card)
        self.assertIn("visible to administrators for follow-up", movement_card)
        dispatch_workflow = app_js.split(
            "function renderDispatchWorkflow() {", 1
        )[1].split("function dispatchStatusLabel", 1)[0]
        self.assertIn("submitted departure manifest", dispatch_workflow)
        self.assertIn("receive-arrivals access", dispatch_workflow)

    def test_dispatcher_code_migration_assigns_matching_dav_location(self):
        migration_path = os.path.join(
            os.path.dirname(__file__),
            "..",
            "supabase_dispatcher_code_location_migration.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        self.assertIn("profile.dispatcher_code)) ~ '^D[1-6]$'", migration)
        self.assertIn("'DAV' || substring(upper(trim(profile.dispatcher_code)) from 2)", migration)
        self.assertIn("join auth.users as auth_user on auth_user.id = profile.id", migration)
        self.assertNotIn("auth_user.raw_app_meta_data ->> 'role' = 'dispatcher'", migration)
        dispatcher_migration_path = os.path.join(
            os.path.dirname(__file__), "..", "supabase_location_dispatch_migration.sql"
        )
        with open(
            dispatcher_migration_path,
            encoding="utf-8",
        ) as dispatcher_migration_file:
            dispatcher_functions = dispatcher_migration_file.read()
        self.assertIn(
            "or users.raw_user_meta_data ->> 'role' = 'dispatcher'",
            dispatcher_functions,
        )
        self.assertIn(
            "or raw_user_meta_data ->> 'role' = 'dispatcher'",
            dispatcher_functions,
        )
        self.assertIn("information_schema.tables", migration)
        self.assertIn("profile_table_count > 1", migration)
        self.assertNotIn("from public.users as profile", migration)
        self.assertIn("can_depart, can_arrive", migration)
        self.assertIn("on conflict (user_id, location_id) do update set", migration)

    def test_dispatch_origin_access_is_any_active_origin_but_requires_assignment(self):
        migration_path = os.path.join(
            os.path.dirname(__file__),
            "..",
            "supabase_dispatch_origin_access_migration.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        helper = migration.split(
            "create or replace function public.dispatch_has_location", 1
        )[1].split(
            "create or replace function public.list_dispatch_movements", 1
        )[0]
        self.assertIn("p_permission = 'depart'", helper)
        self.assertIn("where location.id = p_location_id", helper)
        self.assertIn("and location.active", helper)
        self.assertIn("and assignment.can_depart", helper)
        self.assertNotIn("auth.jwt() -> 'user_metadata'", helper)
        self.assertIn("p_permission = 'arrive' and assignment.can_arrive", helper)

        listing = migration.split(
            "create or replace function public.list_dispatch_movements", 1
        )[1].split("drop policy if exists dispatch_movements_read", 1)[0]
        self.assertIn("or movement.departure_user_id = auth.uid()", listing)
        self.assertIn(
            "movement.status <> 'completed'\n"
            "           and public.dispatch_has_location(movement.origin_location_id, 'depart')",
            listing,
        )
        ism_visibility = listing.split("case\n            when", 1)[1].split(
            "then movement.ism_no", 1
        )[0]
        self.assertNotIn(
            "public.dispatch_has_location(movement.origin_location_id, 'view')",
            ism_visibility,
        )
        self.assertIn("then movement.arrival_manifest_path", listing)
        arrivals_filter = listing.split(
            "p_queue = 'arrivals'", 1
        )[1].split("p_queue = 'completed'", 1)[0]
        self.assertIn("public.dispatch_is_admin()", arrivals_filter)
        self.assertIn("or movement.departure_document_ready", arrivals_filter)
        movement_policy = migration.split(
            "create policy dispatch_movements_read", 1
        )[1].split("drop policy if exists dispatch_audit_read", 1)[0]
        self.assertIn("public.dispatch_has_location(origin_location_id, 'depart')", movement_policy)

    def test_dispatch_page_reuses_eligible_movements_for_count_and_rows(self):
        migration_path = os.path.join(
            os.path.dirname(__file__),
            "..",
            "supabase_dispatch_origin_access_migration.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        page_function = migration.split(
            "create or replace function public.list_dispatch_movements_page", 1
        )[1].split("drop policy if exists dispatch_movements_read", 1)[0]
        self.assertIn("with eligible as materialized", page_function)
        self.assertEqual(page_function.count("public.list_dispatch_movements()"), 1)
        self.assertIn("(select count(*) from eligible)", page_function)
        self.assertIn(
            "jsonb_agg(\n"
            "                to_jsonb(page_row)\n"
            "                order by page_row.departure_at desc, page_row.id",
            page_function,
        )

    def test_app_pages_are_not_cached(self):
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ):
            client = web_app.app.test_client()
            with client.session_transaction() as session:
                session["user_id"] = "test-user"

            index_response = client.get("/")
            dispatch_response = client.get("/dispatcher/add-trip")
            asset_response = client.get("/static/app.js?v=cache-policy-test")
            compressed_asset_response = client.get(
                "/static/app.js?v=cache-policy-test",
                headers={"Accept-Encoding": "gzip"},
            )
            ranged_asset_response = client.get(
                "/static/app.js?v=cache-policy-test",
                headers={"Accept-Encoding": "gzip", "Range": "bytes=0-9"},
            )
            logo_response = client.get("/static/glfs-logo.webp?v=logo-webp-1")
            self.assertEqual(index_response.headers["Cache-Control"], "no-store")
            self.assertEqual(
                dispatch_response.headers["Cache-Control"],
                "no-store",
            )
            self.assertEqual(
                asset_response.headers["Cache-Control"],
                "public, max-age=31536000, immutable",
            )
            self.assertEqual(
                compressed_asset_response.headers["Content-Encoding"],
                "gzip",
            )
            self.assertLess(
                compressed_asset_response.calculate_content_length(),
                asset_response.calculate_content_length(),
            )
            self.assertEqual(ranged_asset_response.status_code, 206)
            self.assertEqual(
                ranged_asset_response.headers.get("Content-Range"),
                f"bytes 0-9/{asset_response.calculate_content_length()}",
            )
            self.assertIsNone(ranged_asset_response.headers.get("Content-Encoding"))
            self.assertEqual(logo_response.mimetype, "image/webp")
            self.assertEqual(
                logo_response.headers["Cache-Control"],
                "public, max-age=31536000, immutable",
            )
            index_response.close()
            dispatch_response.close()
            asset_response.close()
            compressed_asset_response.close()
            ranged_asset_response.close()
            logo_response.close()

    def test_payroll_get_route_is_not_claimed_by_generic_resource_routes(self):
        adapter = web_app.app.url_map.bind("127.0.0.1")

        self.assertEqual(adapter.match("/api/payroll", method="GET")[0], "payroll_report")
        with self.assertRaises(MethodNotAllowed):
            adapter.match("/api/payroll", method="POST")
        self.assertEqual(adapter.match("/api/trips", method="POST")[0], "create_record")

    def test_revenue_api_rejects_unsupported_trend_buckets(self):
        with patch.dict(
            web_app.app.config, {"TESTING": True, "TEST_AUTH_BYPASS": True}
        ), patch.object(web_app, "get_manager") as get_manager:
            response = web_app.app.test_client().get(
                "/api/revenue?start_date=2026-10-01&end_date=2026-10-14&bucket=quarter"
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("day, week, or month", response.json["error"])
        get_manager.assert_not_called()

    def test_revenue_api_passes_selected_trend_bucket_to_dashboard_rpc(self):
        manager = SimpleNamespace(
            revenue_dashboard=lambda filters: {"received_bucket": filters["p_bucket"]}
        )
        with patch.dict(
            web_app.app.config, {"TESTING": True, "TEST_AUTH_BYPASS": True}
        ), patch.object(web_app, "get_manager", return_value=manager):
            response = web_app.app.test_client().get(
                "/api/revenue?start_date=2026-10-01&end_date=2026-10-14&bucket=week"
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["received_bucket"], "week")

    def test_revenue_dashboard_uses_saved_eligibility_and_recorded_expense_sources(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..", "supabase_revenue_dashboard_migration.sql"
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()

        self.assertIn("trip.revenue_status <> 'cancelled'", migration)
        self.assertIn("trip.truck_route_rate", migration)
        self.assertIn("and not coalesce(trip.trip_rate_review_required, true)", migration)
        self.assertIn("and not coalesce(trip.trailer_review_required, true)", migration)
        self.assertIn("row_number() over", migration)
        self.assertIn("partition by\n                    nullif(trim(ism_no), '')", migration)
        self.assertIn("where ism_rank = 1", migration)
        self.assertIn("order by is_revenue_eligible desc, shipment_date asc nulls last, id asc", migration)
        self.assertIn("public.fuel_logs", migration)
        self.assertIn("coalesce(actual_expense, total_cost)", migration)
        self.assertIn("public.payroll_items", migration)
        self.assertIn("period.status in ('reviewed', 'finalized')", migration)
        self.assertIn("coalesce(sum(rate) filter (where item_rank = 1), 0)", migration)
        self.assertIn("public.maintenance", migration)
        self.assertIn("'other_operating_expenses_available', false", migration)
        self.assertIn("'net_operating_revenue_available'", migration)

    def test_known_route_rates_are_bidirectional_and_case_insensitive(self):
        routes = [
            ("DAV2", "PLAS", "200.00"),
            ("PLAS", "DAV2", "200.00"),
            ("DAV1", "DAV2", "200.00"),
            ("DAV2", "DAV1", "200.00"),
            ("DAV1", "PLAS", "200.00"),
            ("PLAS", "DAV1", "200.00"),
            ("GENSAN", "DAV2", "900.00"),
            ("DAV2", "GENSAN", "900.00"),
            ("GENSAN", "PLAS", "900.00"),
            ("PLAS", "GENSAN", "900.00"),
            ("GENSAN", "DAV1", "900.00"),
            ("DAV1", "GENSAN", "900.00"),
            ("gensan", "plas", "900.00"),
            ("GENSAN Distribution Center", "Davao Bottling Plant 1", "900.00"),
            ("Davao Bottling Plant 2", "GENSAN Distribution Center", "900.00"),
            ("PLAS Astorga", "Davao Bottling Plant 1", "200.00"),
            ("Davao Bottling Plant 1", "Davao Bottling Plant 2", "200.00"),
        ]
        for origin, destination, expected in routes:
            with self.subTest(origin=origin, destination=destination):
                self.assertEqual(str(trip_rate(origin, destination)), expected)
        self.assertIsNone(trip_rate(None, "DAV2"))

    def test_payroll_net_and_explicit_overdraft_settlement(self):
        trips = [{"rate": "900.00"}, {"rate": "200.00"}]
        advances = [{"amount": "300.00"}]
        before_settlement = calculate_driver_payroll(trips, advances, "500.00")
        self.assertEqual(before_settlement["gross_pay"], Decimal("1100.00"))
        self.assertEqual(before_settlement["net_before_overdraft"], Decimal("800.00"))
        self.assertEqual(before_settlement["overdraft_deduction"], Decimal("0.00"))
        settled = calculate_driver_payroll(
            trips, advances, "500.00", settle_overdraft=True
        )
        self.assertEqual(settled["overdraft_deduction"], Decimal("500.00"))
        self.assertEqual(settled["final_net_pay"], Decimal("300.00"))
        negative = calculate_driver_payroll(
            [{"rate": "200.00"}], [{"amount": "300.00"}], "500.00"
        )
        self.assertEqual(negative["net_before_overdraft"], Decimal("-100.00"))
        self.assertEqual(negative["remaining_amount_due"], Decimal("100.00"))
        self.assertEqual(negative["overdraft_deduction"], Decimal("0.00"))

    def test_payroll_period_dates_are_validated(self):
        self.assertEqual(period_date("2026-10-01", "Start date").isoformat(), "2026-10-01")
        with self.assertRaisesRegex(ValueError, "valid date"):
            period_date("not-a-date", "Start date")

    def test_payroll_report_uses_routes_without_requiring_trip_times(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        vehicle = manager.add_vehicle("PAY-001", "Toyota", "Hiace", 2022)
        driver = manager.add_driver("Payroll Driver", "PAY-DL-1")
        manager.add_trip(
            vehicle["id"], driver["id"], "DAV2 to PLAS", 0, 0,
            ism_no="ISM-200", shipment_date="2026-10-02",
            time_in="08:00", time_out="10:00", origin="DAV2", destination="PLAS",
        )
        manager.add_trip(
            vehicle["id"], driver["id"], "DAV1 to PLAS", 0, 0,
            ism_no="ISM-201", shipment_date="2026-10-03",
            time_in="08:00", time_out="10:00", origin="DAV1", destination="PLAS",
        )
        manager.add_trip(
            vehicle["id"], driver["id"], "DAV1 to DAV2", 0, 0,
            ism_no="ISM-202", shipment_date="2026-10-04",
            time_in="08:00", origin="DAV1", destination="DAV2",
        )
        manager.add_trip(
            vehicle["id"], driver["id"], "DAV1 to UNKNOWN", 0, 0,
            ism_no="ISM-203", shipment_date="2026-10-05",
            time_in="08:00", time_out="10:00", origin="DAV1", destination="UNKNOWN",
        )

        report = manager.payroll_report("2026-10-01", "2026-10-15")

        self.assertEqual(report["drivers"][0]["gross_pay"], "600.00")
        self.assertEqual(len([trip for trip in report["trips"] if trip["eligible"]]), 3)
        self.assertEqual(
            {trip["issue"] for trip in report["issues"]},
            {"Unconfigured Route"},
        )

    def test_payroll_report_filters_cash_advances_by_advance_date(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        driver = manager.add_driver("Advance Driver", "PAY-DL-ADVANCE")
        client.tables["payroll_periods"] = [{
            "id": 2,
            "start_date": "2026-11-01",
            "end_date": "2026-11-30",
            "status": "draft",
        }]
        client.tables["cash_advances"] = [
            {
                "id": 1,
                "payroll_period_id": 2,
                "driver_id": driver["id"],
                "advance_date": "2026-11-04",
                "amount": "2000.00",
            },
            {
                "id": 2,
                "payroll_period_id": 2,
                "driver_id": driver["id"],
                "advance_date": "2026-11-06",
                "amount": "500.00",
            },
            {
                "id": 3,
                "payroll_period_id": 2,
                "driver_id": driver["id"],
                "advance_date": "2026-11-09",
                "amount": "300.00",
            },
        ]

        report = manager.payroll_report("2026-11-01", "2026-11-08")

        self.assertEqual(len(report["cash_advances"]), 2)
        self.assertEqual(report["drivers"][0]["cash_advances"], "2500.00")
        self.assertEqual(report["drivers"][0]["net_before_overdraft"], "-2500.00")

    def test_payroll_matches_imported_trip_driver_name_when_driver_id_is_missing(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        vehicle = manager.add_vehicle("PAY-IMPORT", "Toyota", "Hiace", 2022)
        driver = manager.add_driver("Imported Driver", "PAY-DL-IMPORT")
        manager.add_trip(
            vehicle["id"], driver["id"], "DAV1 to PLAS", 0, 0,
            ism_no="ISM-IMPORT", shipment_date="2026-10-03",
            origin="DAV1", destination="PLAS",
        )
        client.tables["trips"][0]["driver_id"] = None
        client.tables["trips"][0]["driver_name"] = "  imported   DRIVER "

        report = manager.payroll_report("2026-10-01", "2026-10-15")

        self.assertEqual(report["trips"][0]["driver_id"], driver["id"])
        self.assertTrue(report["trips"][0]["eligible"])
        self.assertEqual(report["trips"][0]["rate"], "200.00")
        self.assertEqual(report["drivers"][0]["gross_pay"], "200.00")

    def test_payroll_uses_configured_driver_trip_allowances(self):
        client = FakeSupabaseClient()
        client.tables["driver_pay_rates"] = [
            {"pallet_capacity": 50, "route_class": "short", "allowance": "275.00"},
            {"pallet_capacity": 50, "route_class": "long", "allowance": "900.00"},
            {"pallet_capacity": 46, "route_class": "short", "allowance": "250.00"},
            {"pallet_capacity": 46, "route_class": "long", "allowance": "850.00"},
            {"pallet_capacity": 36, "route_class": "short", "allowance": "200.00"},
            {"pallet_capacity": 36, "route_class": "long", "allowance": "800.00"},
        ]
        manager = FleetManager(client=client)
        vehicle = manager.add_vehicle("PAY-RATE", "Toyota", "Hiace", 2022)
        driver = manager.add_driver("Rate Driver", "PAY-DL-RATE")
        manager.add_trip(
            vehicle["id"], driver["id"], "DAV1 to PLAS", 0, 0,
            ism_no="ISM-PAY-RATE", shipment_date="2026-10-03",
            origin="DAV1", destination="PLAS",
        )
        client.tables["trips"][0]["pallet_capacity"] = 50
        client.tables["trips"][0]["trip_classification"] = "short"

        report = manager.payroll_report("2026-10-01", "2026-10-15")

        self.assertEqual(report["trips"][0]["rate"], "275.00")
        self.assertEqual(report["drivers"][0]["gross_pay"], "275.00")

    def test_per_trip_allowance_overrides_matrix_and_pays_duplicate_ism_to_both_drivers(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        vehicle = manager.add_vehicle("PAY-MUA528", "FAW", "Truck", 2022)
        drivers = [
            manager.add_driver("Juit Tado", "PAY-DL-JUIT"),
            manager.add_driver("Raymon Bañas", "PAY-DL-RAYMON"),
        ]
        for index, (driver, amount) in enumerate(
            zip(drivers, ("450.00", "900.00"))
        ):
            manager.add_trip(
                vehicle["id"], driver["id"], "DAV2 to GENSAN", 0, 0,
                ism_no="32321480", shipment_date="2026-12-03",
                origin="DAV2", destination="GENSAN",
            )
            trip = client.tables["trips"][-1]
            trip["pallet_capacity"] = None if index == 0 else 46
            trip["trip_classification"] = None if index == 0 else "long"
            trip["driver_allowance"] = amount

        report = manager.payroll_report("2026-11-30", "2026-12-06")

        self.assertEqual(
            sorted(trip["rate"] for trip in report["trips"]),
            ["450.00", "900.00"],
        )
        self.assertTrue(all(trip["eligible"] for trip in report["trips"]))
        self.assertEqual(
            {driver["gross_pay"] for driver in report["drivers"]},
            {"450.00", "900.00"},
        )
        trip_rows = manager.list_trips()
        self.assertEqual(
            sorted(row["driver_allowance"] for row in trip_rows),
            ["450.00", "900.00"],
        )

    def test_ism_32290672_uses_mub285_and_1100_allowance(self):
        snippets_path = os.path.join(os.path.dirname(__file__), "..", "Sql snippets")
        mapping_path = os.path.join(
            snippets_path, "replace_trip_mapping_20261130_20261206.sql"
        )
        import_path = os.path.join(
            snippets_path, "supabase_import_trip_logs_20261130_20261206.sql"
        )
        with open(mapping_path, encoding="utf-8") as mapping_file:
            mapping_rows = [line.strip() for line in mapping_file if "'32290672'" in line]
        with open(import_path, encoding="utf-8") as import_file:
            normalized_import = " ".join(import_file.read().split())

        self.assertEqual(len(mapping_rows), 1)
        self.assertIn(
            "('32290672', 'Nolito Samarca', 'LAS2006', 'MUB285', 50, 1100, false)",
            mapping_rows[0],
        )
        self.assertIn(
            "('2026-12-01', '32290672', '2026-12-01', null, '01:22', "
            "'DAV1', 'GENSAN', '50P ROYAL KASALO FULLS', null, "
            "'LAS 2006', 'NOLITO SAMARCA', 'MUB285')",
            normalized_import,
        )

    def test_payroll_matches_unique_imported_last_name_to_registered_driver(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        driver = manager.add_driver("Rey Madamba", "PAY-DL-MADAMBA")
        client.tables["trips"] = [{
            "id": 21,
            "driver_id": None,
            "driver_name": "  MADAMBA ",
            "ism_no": "ISM-MADAMBA",
            "shipment_date": "2026-10-03",
            "origin": "DAV1",
            "destination": "PLAS",
            "time_in": None,
            "time_out": None,
        }]

        report = manager.payroll_report("2026-10-01", "2026-10-15")

        self.assertEqual(report["trips"][0]["driver_id"], driver["id"])
        self.assertEqual(report["trips"][0]["driver_name"], "Rey Madamba")
        self.assertEqual(report["trips"][0]["driver_key"], f"id:{driver['id']}")
        self.assertEqual(report["drivers"][0]["gross_pay"], "200.00")
        self.assertEqual(report["drivers"][0]["total_trips"], 1)

    def test_payroll_does_not_guess_when_imported_last_name_is_ambiguous(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        manager.add_driver("Rey Madamba", "PAY-DL-MADAMBA-1")
        manager.add_driver("Jose Madamba", "PAY-DL-MADAMBA-2")
        client.tables["trips"] = [{
            "id": 22,
            "driver_id": None,
            "driver_name": "Madamba",
            "ism_no": "ISM-MADAMBA-AMBIGUOUS",
            "shipment_date": "2026-10-03",
            "origin": "DAV1",
            "destination": "PLAS",
            "time_in": None,
            "time_out": None,
        }]

        report = manager.payroll_report("2026-10-01", "2026-10-15")

        self.assertIsNone(report["trips"][0]["driver_id"])
        self.assertEqual(report["trips"][0]["driver_name"], "Madamba")
        self.assertEqual(report["trips"][0]["rate"], "200.00")
        self.assertEqual(
            [driver["gross_pay"] for driver in report["drivers"]],
            ["200.00"],
        )

    def test_payroll_calculates_unassigned_import_by_route_without_ism_or_times(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        manager.add_driver("Registered Driver", "PAY-DL-REGISTERED")
        client.tables["trips"] = [{
            "id": 12,
            "driver_id": None,
            "driver_name": "Manifest Only Driver",
            "ism_no": None,
            "shipment_date": "2026-10-03",
            "origin": "PLAS",
            "destination": "DAV1",
            "time_in": None,
            "time_out": None,
        }]

        report = manager.payroll_report("2026-10-01", "2026-10-15")

        self.assertEqual(report["trips"][0]["rate"], "200.00")
        self.assertTrue(report["trips"][0]["eligible"])
        self.assertEqual(report["trips"][0]["issue"], None)
        self.assertEqual(report["drivers"][0]["driver_name"], "Manifest Only Driver")
        self.assertEqual(report["drivers"][0]["gross_pay"], "200.00")

    def test_review_rejects_unassigned_trip_after_showing_route_earnings(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        client.tables["trips"] = [{
            "id": 12,
            "driver_id": None,
            "driver_name": "Manifest Only Driver",
            "ism_no": "ISM-IMPORT",
            "shipment_date": "2026-10-03",
            "origin": "GENSAN",
            "destination": "PLAS",
            "time_in": None,
            "time_out": None,
        }]

        report = manager.payroll_report("2026-10-01", "2026-10-15")
        self.assertEqual(report["drivers"][0]["gross_pay"], "900.00")
        with self.assertRaisesRegex(ValueError, "registered driver"):
            manager.review_payroll(
                "2026-10-01", "2026-10-15",
                "00000000-0000-0000-0000-000000000001",
            )

    def test_payroll_counts_configured_route_without_trip_times(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        vehicle = manager.add_vehicle("PAY-INCOMPLETE", "Toyota", "Hiace", 2022)
        driver = manager.add_driver("Incomplete Driver", "PAY-DL-INCOMPLETE")
        manager.add_trip(
            vehicle["id"], driver["id"], "GENSAN to PLAS", 0, 0,
            ism_no="ISM-INCOMPLETE", shipment_date="2026-10-03",
            time_in="08:00", origin="GENSAN", destination="PLAS",
        )

        report = manager.payroll_report("2026-10-01", "2026-10-15")

        self.assertEqual(report["trips"][0]["rate"], "900.00")
        self.assertTrue(report["trips"][0]["eligible"])
        self.assertIsNone(report["trips"][0]["issue"])
        self.assertEqual(report["drivers"][0]["gross_pay"], "900.00")

    def test_payroll_normalizes_full_warehouse_names_for_driver_trip_rates(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        driver = manager.add_driver("Named Route Driver", "PAY-DL-NAMED-ROUTE")
        client.tables["trips"] = [
            {
                "id": 31,
                "driver_id": driver["id"],
                "driver_name": driver["name"],
                "ism_no": "ISM-NAMED-LONG",
                "shipment_date": "2026-10-03",
                "origin": "GENSAN Distribution Center",
                "destination": "Davao Bottling Plant 1",
            },
            {
                "id": 32,
                "driver_id": driver["id"],
                "driver_name": driver["name"],
                "ism_no": "ISM-NAMED-SHORT",
                "shipment_date": "2026-10-04",
                "origin": "PLAS Astorga",
                "destination": "Davao Bottling Plant 2",
            },
        ]

        report = manager.payroll_report("2026-10-01", "2026-10-15")

        rates_by_ism = {trip["ism_no"]: trip["rate"] for trip in report["trips"]}
        self.assertEqual(rates_by_ism, {
            "ISM-NAMED-LONG": "900.00",
            "ISM-NAMED-SHORT": "200.00",
        })
        self.assertTrue(all(trip["eligible"] for trip in report["trips"]))
        self.assertEqual(report["issues"], [])
        self.assertEqual(report["drivers"][0]["gross_pay"], "1100.00")

    def test_review_snapshots_eligible_trip_rates(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        vehicle = manager.add_vehicle("PAY-002", "Toyota", "Hiace", 2022)
        driver = manager.add_driver("Reviewed Driver", "PAY-DL-2")
        manager.add_trip(
            vehicle["id"], driver["id"], "GENSAN to DAV2", 0, 0,
            ism_no="ISM-900", shipment_date="2026-10-05",
            time_in="08:00", time_out="16:00",
            origin="GENSAN", destination="DAV2",
        )
        client.tables["trips"][0]["truck_route_rate"] = "11000.00"

        report = manager.review_payroll(
            "2026-10-01", "2026-10-15", "00000000-0000-0000-0000-000000000001"
        )

        self.assertEqual(report["status"], "reviewed")
        self.assertEqual(report["trips"][0]["rate"], "900.00")
        self.assertEqual(report["trips"][0]["truck_route_rate"], "11000.00")
        self.assertEqual(report["drivers"][0]["gross_pay"], "900.00")
        self.assertEqual(client.tables["payroll_items"][0]["trip_id"], 1)
        self.assertEqual(client.tables["payroll_items"][0]["rate"], "900.00")
        self.assertEqual(client.tables["payroll_items"][0]["truck_route_rate"], "11000.00")

    def test_payroll_report_api_returns_existing_trip_line_items(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        vehicle = manager.add_vehicle("PAY-003", "Toyota", "Hiace", 2022)
        driver = manager.add_driver("API Payroll Driver", "PAY-DL-3")
        manager.add_trip(
            vehicle["id"], driver["id"], "DAV1 to DAV2", 0, 0,
            ism_no="ISM-API", shipment_date="2026-10-06",
            time_in="08:00", time_out="11:00",
            origin="DAV1", destination="DAV2",
        )
        with patch.object(web_app, "manager", manager), patch.dict(
            web_app.app.config, {"TESTING": True, "TEST_AUTH_BYPASS": True}
        ):
            response = web_app.app.test_client().get(
                "/api/payroll?start_date=2026-10-01&end_date=2026-10-15"
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["trips"][0]["ism_no"], "ISM-API")
        self.assertEqual(response.json["trips"][0]["rate"], "200.00")

    def test_payroll_pdf_export_matches_selected_report_filters(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        vehicle = manager.add_vehicle("PAY-XLS-1", "Toyota", "Hiace", 2022)
        first_driver = manager.add_driver("Excel Payroll Driver", "PAY-XLS-DL-1")
        second_driver = manager.add_driver("Other Payroll Driver", "PAY-XLS-DL-2")
        manager.add_trip(
            vehicle["id"], first_driver["id"], "DAV1 to DAV2", 0, 0,
            ism_no="ISM-XLS-MATCH", shipment_date="2026-10-05",
            origin="DAV1", destination="DAV2",
        )
        manager.add_trip(
            vehicle["id"], first_driver["id"], "DAV1 to DAV2", 0, 0,
            ism_no="ISM-XLS-OTHER", shipment_date="2026-10-06",
            origin="DAV1", destination="DAV2",
        )
        manager.add_trip(
            vehicle["id"], second_driver["id"], "GENSAN to DAV2", 0, 0,
            ism_no="ISM-XLS-MATCH-OTHER", shipment_date="2026-10-07",
            origin="GENSAN", destination="DAV2",
        )
        with patch.object(web_app, "manager", manager), patch.dict(
            web_app.app.config, {"TESTING": True, "TEST_AUTH_BYPASS": True}
        ), patch.object(
            web_app,
            "build_payroll_pdf_report",
            wraps=web_app.build_payroll_pdf_report,
        ) as build_report:
            response = web_app.app.test_client().get(
                "/api/payroll/export?start_date=2026-10-01&end_date=2026-10-15"
                f"&driver_id={first_driver['id']}&ism_no=MATCH&origin=DAV1&destination=DAV2"
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "application/pdf")
        self.assertIn("payroll-2026-10-01-to-2026-10-15.pdf", response.headers["Content-Disposition"])
        self.assertTrue(response.data.startswith(b"%PDF-"))
        self.assertTrue(response.data.rstrip().endswith(b"%%EOF"))
        self.assertRegex(response.data, rb"/MediaBox\s+\[\s*0\s+0\s+612\s+792\s*\]")

        report, trips, drivers, start_date, end_date, filters = build_report.call_args.args
        self.assertEqual((start_date, end_date), ("2026-10-01", "2026-10-15"))
        self.assertEqual(filters["driver_id"], "Excel Payroll Driver")
        self.assertEqual(filters["ism_no"], "MATCH")
        self.assertEqual(filters["origin"], "DAV1")
        self.assertEqual(filters["destination"], "DAV2")
        self.assertEqual([trip["ism_no"] for trip in trips], ["ISM-XLS-MATCH"])
        self.assertEqual([driver["driver_name"] for driver in drivers], ["Excel Payroll Driver"])
        self.assertEqual(len(report["drivers"]), 2)

    def test_payroll_pdf_export_includes_each_driver_for_printable_statements(self):
        client = FakeSupabaseClient()
        manager = FleetManager(client=client)
        vehicle = manager.add_vehicle("PAY-XLS-2", "Toyota", "Hiace", 2022)
        drivers = [
            manager.add_driver("First Payslip Driver", "PAY-XLS-DL-3"),
            manager.add_driver("Second Payslip Driver", "PAY-XLS-DL-4"),
        ]
        for index, driver in enumerate(drivers, start=1):
            manager.add_trip(
                vehicle["id"], driver["id"], "DAV1 to DAV2", 0, 0,
                ism_no=f"ISM-PAYSLIP-{index}", shipment_date=f"2026-10-0{index}",
                origin="DAV1", destination="DAV2",
            )
        with patch.object(web_app, "manager", manager), patch.dict(
            web_app.app.config, {"TESTING": True, "TEST_AUTH_BYPASS": True}
        ), patch.object(
            web_app,
            "build_payroll_pdf_report",
            wraps=web_app.build_payroll_pdf_report,
        ) as build_report:
            response = web_app.app.test_client().get(
                "/api/payroll/export?start_date=2026-10-01&end_date=2026-10-15"
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "application/pdf")
        self.assertTrue(response.data.startswith(b"%PDF-"))
        self.assertTrue(response.data.rstrip().endswith(b"%%EOF"))
        report, trips, drivers, _, _, _ = build_report.call_args.args
        self.assertEqual(
            [driver["driver_name"] for driver in drivers],
            ["First Payslip Driver", "Second Payslip Driver"],
        )
        self.assertEqual(len(report["drivers"]), 2)
        self.assertEqual(len(trips), 2)
        payroll_number = build_report.call_args.kwargs["payroll_number"]
        self.assertRegex(payroll_number, r"^X[0-9A-F]{32}$")

    def test_payroll_pdf_assigns_unique_document_and_transaction_ids_per_driver(self):
        drivers = [
            {"driver_id": index, "driver_key": f"id:{index}", "driver_name": f"Driver {index}"}
            for index in range(1, 4)
        ]
        trips = [{
            "driver_id": index,
            "driver_key": f"id:{index}",
            "driver_name": f"Driver {index}",
            "payroll_date": "2026-11-10",
            "ism_no": f"ISM-{index}",
            "origin": "DAV1",
            "destination": "DAV2",
            "rate": "200.00",
            "eligible": True,
        } for index in range(1, 4)]
        paragraph_texts = self.build_payroll_pdf_paragraph_texts(
            {"status": "draft", "drivers": drivers},
            trips,
            drivers,
            start_date="2026-11-09",
            end_date="2026-11-15",
        )

        for index in range(1, 4):
            document_number = f"PAY-1-2026-11-09-TO-2026-11-15-DOC-{index:03d}"
            transaction_id = f"TXN-{document_number}"
            self.assertIn(document_number, " ".join(paragraph_texts))
            self.assertIn(transaction_id, " ".join(paragraph_texts))
            self.assertIn(
                f"Document {index} of 3",
                " ".join(paragraph_texts),
            )
        all_text = " ".join(paragraph_texts)
        self.assertIn("Payroll Report #1", all_text)
        self.assertIn("NOV 9–15, 2026", all_text)
        self.assertIn("Document Number:", all_text)
        self.assertIn("Transaction ID:", all_text)
        next_payroll_text = " ".join(
            self.build_payroll_pdf_paragraph_texts(
                {"status": "draft", "drivers": drivers},
                trips,
                drivers,
                payroll_number=2,
            )
        )
        self.assertNotIn(
            "PAY-1-2026-11-09-TO-2026-11-15-DOC-001",
            next_payroll_text,
        )
        self.assertIn(
            "PAY-2-2026-10-01-TO-2026-10-31-DOC-001",
            next_payroll_text,
        )

    def test_payroll_pdf_uses_one_trip_table_per_driver(self):
        drivers = [
            {"driver_id": index, "driver_key": f"id:{index}", "driver_name": f"Driver {index}"}
            for index in range(1, 3)
        ]
        trips = [{
            "driver_id": 1,
            "driver_key": "id:1",
            "driver_name": "Driver 1",
            "payroll_date": "2026-11-09",
            "ism_no": f"ISM-{index:03d}",
            "origin": "DAV1",
            "destination": "DAV2",
            "rate": "200.00",
            "eligible": True,
        } for index in range(1, 26)]
        trips.append({
            "driver_id": 2,
            "driver_key": "id:2",
            "driver_name": "Driver 2",
            "payroll_date": "2026-11-09",
            "ism_no": "ISM-DRIVER-2",
            "origin": "DAV1",
            "destination": "DAV2",
            "rate": "200.00",
            "eligible": True,
        })
        paragraph_texts = self.build_payroll_pdf_paragraph_texts(
            {"status": "draft", "drivers": drivers},
            trips,
            drivers,
            start_date="2026-11-09",
            end_date="2026-11-15",
        )

        self.assertNotIn("Trip details", paragraph_texts)
        self.assertEqual(
            sum(text.startswith("EMPLOYEE PAYSLIP ·") for text in paragraph_texts),
            2,
        )
        self.assertEqual(
            sum(text == "ISM-001" for text in paragraph_texts),
            1,
        )
        self.assertEqual(
            sum(text == "ISM-025" for text in paragraph_texts),
            1,
        )

    def test_generate_payroll_saves_snapshot_for_archive_and_pdf_download(self):
        manager = FleetManager(client=FakeSupabaseClient())
        vehicle = manager.add_vehicle("PAY-ARCHIVE-1", "Toyota", "Hiace", 2022)
        driver = manager.add_driver("Archived Payroll Driver", "PAY-ARCHIVE-DL-1")
        manager.add_trip(
            vehicle["id"], driver["id"], "DAV1 to DAV2", 0, 0,
            ism_no="ISM-ARCHIVED", shipment_date="2026-10-05",
            origin="DAV1", destination="DAV2",
        )
        with patch.object(web_app, "manager", manager), patch.dict(
            web_app.app.config, {"TESTING": True, "TEST_AUTH_BYPASS": True}
        ), patch.object(
            web_app,
            "build_payroll_pdf_report",
            wraps=web_app.build_payroll_pdf_report,
        ) as build_report:
            client = web_app.app.test_client()
            csrf_token = client.get("/api/auth/csrf").json["csrf_token"]
            response = client.post(
                "/api/payroll/generated",
                json={
                    "start_date": "2026-10-01",
                    "end_date": "2026-10-15",
                    "filters": {"origin": "DAV1"},
                },
                headers={"X-CSRF-Token": csrf_token},
            )
            archive = client.get("/api/payroll/generated")
            pdf_response = client.get(
                f"/api/payroll/generated/{response.json['generated']['id']}/pdf"
            )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json["generated"]["start_date"], "2026-10-01")
        self.assertEqual(response.json["generated"]["filters"]["origin"], "DAV1")
        saved = manager.client.tables["generated_payroll_reports"][0]
        self.assertEqual(saved["trip_snapshot"][0]["ism_no"], "ISM-ARCHIVED")
        self.assertEqual(saved["driver_snapshot"][0]["driver_name"], "Archived Payroll Driver")
        self.assertEqual(archive.status_code, 200)
        self.assertEqual(len(archive.json["reports"]), 1)
        self.assertEqual(pdf_response.status_code, 200)
        self.assertEqual(pdf_response.mimetype, "application/pdf")
        self.assertEqual(
            build_report.call_args.kwargs["payroll_number"],
            response.json["generated"]["id"],
        )
        self.assertRegex(
            pdf_response.data,
            rb"/MediaBox\s+\[\s*0\s+0\s+612\s+792\s*\]",
        )
        self.assertTrue(pdf_response.data.startswith(b"%PDF-"))

    def test_generated_payroll_storage_migration_is_admin_only(self):
        migration_path = os.path.join(
            os.path.dirname(__file__),
            "..",
            "Sql snippets",
            "supabase_generated_payroll_migration.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read().lower()
        self.assertIn(
            "create table if not exists public.generated_payroll_reports",
            migration,
        )
        self.assertIn(
            "alter table public.generated_payroll_reports enable row level security",
            migration,
        )
        self.assertIn(
            "revoke all on public.generated_payroll_reports from anon, authenticated",
            migration,
        )

    def test_generated_payroll_archive_paginates_saved_reports(self):
        manager = FleetManager(client=FakeSupabaseClient())
        for day in range(1, 31):
            manager.client.table("generated_payroll_reports").insert({
                "start_date": "2026-10-01",
                "end_date": "2026-10-15",
                "status": "draft",
                "filters": {},
                "driver_count": 1,
                "eligible_trip_count": 1,
                "gross_pay": "200.00",
                "net_payable": "200.00",
                "created_at": f"2026-11-{day:02d}T00:00:00+00:00",
            }).execute()
        with patch.object(web_app, "manager", manager), patch.dict(
            web_app.app.config, {"TESTING": True, "TEST_AUTH_BYPASS": True}
        ):
            response = web_app.app.test_client().get("/api/payroll/generated?page=2")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["page"], 2)
        self.assertEqual(response.json["page_size"], 25)
        self.assertEqual(response.json["total"], 30)
        self.assertEqual(len(response.json["reports"]), 5)

    def test_generated_payroll_archive_loading_has_timeout_and_retry(self):
        app_js_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "app.js"
        )
        with open(app_js_path, encoding="utf-8") as app_js_file:
            app_js = app_js_file.read()

        load_function = app_js.split(
            "async function loadGeneratedPayroll()", 1
        )[1].split("function renderGeneratedPayroll()", 1)[0]
        render_function = app_js.split(
            "function renderGeneratedPayroll()", 1
        )[1].split("function ", 1)[0]
        self.assertIn("window.setTimeout(() => controller.abort(), 15000)", load_function)
        self.assertIn("generated.error = error.name === \"AbortError\"", load_function)
        self.assertIn("generated.loading = false", load_function)
        self.assertIn(
            "if (!generated.loading && !generated.loaded && !generated.error)",
            render_function,
        )
        self.assertIn("data-action=\"generated-payroll-retry\"", app_js)
        self.assertIn(
            "state.page === \"generated-payroll\"",
            app_js.split('if (button.dataset.action === "retry"', 1)[1],
        )

    def test_payroll_excel_omits_reference_columns_and_keeps_nonpayable_line(self):
        from excel_report import build_payroll_excel_report

        trip = {
            "id": 50,
            "driver_id": 1,
            "driver_key": "id:1",
            "driver_name": "Payroll Reference Driver",
            "payroll_date": "2026-10-01",
            "ism_no": "ISM-ORIGINAL",
            "origin": "DAV2",
            "destination": "GENSAN",
            "pallet_capacity": 46,
            "trip_classification": "long",
            "driver_allowance": "900.00",
            "eligible": True,
            "reference_trip_id": 12,
            "reference_trip_ism_no": "ISM-REFERENCE",
            "reference_trip_date": "2026-09-30",
            "reference_trip_origin": "GENSAN",
            "reference_trip_destination": "DAV2",
            "reference_match_status": "Reverse Route Matched",
        }
        reference_only_trip = {
            **trip,
            "id": 12,
            "payroll_date": "2026-09-30",
            "ism_no": "ISM-REFERENCE",
            "origin": "GENSAN",
            "destination": "DAV2",
            "driver_allowance": "0.00",
            "rate": "0.00",
            "eligible": False,
            "reference_only": True,
            "issue": "REFERENCE ONLY – NOT PAYABLE",
        }
        driver = {
            "driver_id": 1,
            "driver_key": "id:1",
            "driver_name": "Payroll Reference Driver",
            "gross_pay": "900.00",
            "net_before_overdraft": "900.00",
            "final_net_pay": "900.00",
            "cash_advances": "0.00",
            "overdraft_transactions": [],
        }
        workbook_stream = build_payroll_excel_report(
            {
                "status": "draft",
                "trips": [trip, reference_only_trip],
                "drivers": [driver],
                "issues": [],
                "cash_advances": [],
                "audit_history": [],
            },
            [trip, reference_only_trip],
            [driver],
            "2026-10-01",
            "2026-10-15",
            {},
        )
        workbook = load_workbook(workbook_stream, data_only=True)

        payslip_name = next(
            name for name in workbook.sheetnames
            if name.startswith("Payslip Payroll Reference")
        )
        payslip = workbook[payslip_name]
        self.assertEqual(payslip["C11"].value, "Original Route")
        self.assertEqual(payslip["D11"].value, "Capacity")
        self.assertEqual(payslip["G11"].value, "Review")
        self.assertEqual(payslip["C12"].value, "DAV2 to GENSAN")
        self.assertEqual(payslip["G13"].value, "REFERENCE ONLY – NOT PAYABLE")
        self.assertNotIn(
            "Reference Trip",
            [payslip.cell(row=11, column=column).value for column in range(1, 8)],
        )
        self.assertEqual(workbook["Trip Details"]["J5"].value, "Review")

    def test_payroll_pdf_omits_empty_adjustments_and_review_trips_from_payslip(self):
        trips = [
            {
                "driver_id": 1,
                "driver_key": "id:1",
                "driver_name": "Review Driver",
                "payroll_date": "2026-10-01",
                "ism_no": "ISM-PAYABLE-01",
                "origin": "DAV1",
                "destination": "DAV2",
                "rate": "200.00",
                "eligible": True,
                "reference_trip_id": 12,
                "reference_trip_ism_no": "ISM-REFERENCE-ONLY",
                "reference_trip_date": "2026-09-30",
                "reference_trip_origin": "DAV1",
                "reference_trip_destination": "PLAS",
                "reference_match_status": "Fallback Reference",
                "reference_trip_note": "Latest previous trip according to records",
            },
            {
                "driver_id": 1,
                "driver_key": "id:1",
                "driver_name": "Review Driver",
                "payroll_date": "2026-10-02",
                "ism_no": "ISM-REVIEW-ONLY",
                "origin": "DAV1",
                "destination": None,
                "rate": None,
                "eligible": False,
                "issue": "Missing origin or destination",
            },
        ]
        drivers = [{
            "driver_id": 1,
            "driver_key": "id:1",
            "driver_name": "Review Driver",
            "gross_pay": "200.00",
            "cash_advances": "0.00",
            "net_before_overdraft": "200.00",
            "final_net_pay": "200.00",
            "overdraft_transactions": [],
        }]
        report = {
            "status": "draft",
            "trips": trips,
            "drivers": drivers,
            "issues": [trips[1]],
            "cash_advances": [],
            "audit_history": [],
        }

        paragraph_texts = self.build_payroll_pdf_paragraph_texts(
            report, trips, drivers
        )

        self.assertIn("Trips requiring review", paragraph_texts)
        self.assertEqual(paragraph_texts.count("ISM-REVIEW-ONLY"), 1)
        self.assertEqual(paragraph_texts.count("ISM-PAYABLE-01"), 1)
        self.assertFalse(any(
            "ISM-REFERENCE-ONLY" in text
            or "Latest previous trip according to records" in text
            for text in paragraph_texts
        ))
        self.assertNotIn("Cash advance details", paragraph_texts)
        self.assertNotIn("Overdraft transaction history", paragraph_texts)
        self.assertNotIn("Opening overdraft", paragraph_texts)
        self.assertNotIn("Net before overdraft", paragraph_texts)

    def test_payroll_pdf_includes_reference_only_trip_as_nonpayable_line(self):
        payable_trip = {
            "driver_id": 1,
            "driver_key": "id:1",
            "driver_name": "Reference Driver",
            "payroll_date": "2026-12-07",
            "ism_no": "ISM-PAYABLE",
            "origin": "DAV2",
            "destination": "GENSAN",
            "pallet_capacity": 50,
            "trip_classification": "long",
            "driver_allowance": "1100.00",
            "eligible": True,
            "reference_trip_id": 12,
            "reference_trip_ism_no": "ISM-REFERENCE",
            "reference_trip_date": "2026-12-05",
            "reference_trip_origin": "GENSAN",
            "reference_trip_destination": "DAV2",
            "reference_match_status": "Reverse Route Matched",
        }
        reference_trip = {
            "driver_id": 1,
            "driver_key": "id:1",
            "driver_name": "Reference Driver",
            "payroll_date": "2026-12-05",
            "ism_no": "ISM-REFERENCE",
            "origin": "GENSAN",
            "destination": "DAV2",
            "pallet_capacity": 50,
            "trip_classification": "long",
            "driver_allowance": "0.00",
            "rate": "0.00",
            "eligible": False,
            "reference_only": True,
            "issue": "REFERENCE ONLY – NOT PAYABLE",
        }
        trips = [payable_trip, reference_trip]
        driver = {
            "driver_id": 1,
            "driver_key": "id:1",
            "driver_name": "Reference Driver",
            "gross_pay": "1100.00",
            "cash_advances": "0.00",
            "net_before_overdraft": "1100.00",
            "final_net_pay": "1100.00",
            "overdraft_transactions": [],
        }

        paragraph_texts = self.build_payroll_pdf_paragraph_texts(
            {
                "status": "draft",
                "trips": trips,
                "drivers": [driver],
                "cash_advances": [],
                "audit_history": [],
            },
            trips,
            [driver],
        )

        self.assertIn("REFERENCE ONLY – NOT PAYABLE", paragraph_texts)
        self.assertNotIn("Reference trip", paragraph_texts)
        self.assertNotIn("No Reference Trip Found", paragraph_texts)
        self.assertEqual(
            sum("ISM-REFERENCE" in text for text in paragraph_texts),
            1,
        )
        self.assertIn("PHP 1,100.00", paragraph_texts)
        self.assertIn("PHP 0.00", paragraph_texts)

    def test_payroll_pdf_includes_nonzero_advance_and_overdraft_details(self):
        driver = {
            "driver_id": 1,
            "driver_key": "id:1",
            "driver_name": "Adjustment Driver",
            "gross_pay": "1000.00",
            "cash_advances": "200.00",
            "opening_overdraft": "500.00",
            "new_overdraft": "0.00",
            "overdraft_deduction": "100.00",
            "remaining_overdraft": "400.00",
            "net_before_overdraft": "800.00",
            "final_net_pay": "700.00",
            "overdraft_transactions": [{
                "effective_date": "2026-10-01",
                "transaction_type": "deduction",
                "amount": "100.00",
                "remarks": "Payroll deduction",
            }],
        }
        trips = [{
            "driver_id": 1,
            "driver_key": "id:1",
            "driver_name": "Adjustment Driver",
            "payroll_date": "2026-10-15",
            "ism_no": "ISM-ADJUSTMENT",
            "origin": "DAV1",
            "destination": "DAV2",
            "rate": "1000.00",
            "eligible": True,
        }]
        report = {
            "status": "draft",
            "trips": trips,
            "drivers": [driver],
            "issues": [],
            "cash_advances": [{
                "driver_id": 1,
                "advance_date": "2026-10-01",
                "amount": "200.00",
                "reference": "ADV-001",
                "remarks": "Cash advance",
            }],
            "audit_history": [],
        }

        paragraph_texts = self.build_payroll_pdf_paragraph_texts(
            report, trips, [driver]
        )

        self.assertIn("Cash advance details", paragraph_texts)
        self.assertIn("Overdraft transaction history", paragraph_texts)
        self.assertIn("Cash advances", paragraph_texts)
        self.assertIn("Opening overdraft", paragraph_texts)
        self.assertIn("Overdraft deduction", paragraph_texts)
        self.assertIn("Outstanding overdraft", paragraph_texts)

    def test_payroll_pdf_paginates_long_trip_lists_in_portrait(self):
        trips = [{
            "driver_id": 1,
            "driver_key": "id:1",
            "driver_name": "Long Report Driver",
            "payroll_date": f"2026-10-{day:02d}",
            "ism_no": f"ISM-{day:03d}",
            "origin": "DAV1",
            "destination": "DAV2",
            "rate": "200.00",
            "truck_route_rate": "12000.00",
            "eligible": True,
        } for day in range(1, 41)]
        drivers = [{
            "driver_id": 1,
            "driver_key": "id:1",
            "driver_name": "Long Report Driver",
            "gross_pay": "8000.00",
            "cash_advances": "250.00",
            "net_before_overdraft": "7750.00",
            "final_net_pay": "7750.00",
            "overdraft_transactions": [],
        }]
        report = {
            "status": "reviewed",
            "trips": trips,
            "drivers": drivers,
            "issues": [],
            "cash_advances": [],
            "audit_history": [],
        }

        pdf = web_app.build_payroll_pdf_report(
            report,
            trips,
            drivers,
            "2026-10-01",
            "2026-10-31",
            {"driver_id": "", "ism_no": "", "origin": "", "destination": ""},
        ).getvalue()

        self.assertRegex(
            pdf,
            rb"/MediaBox\s+\[\s*0\s+0\s+612\s+792\s*\]",
        )
        self.assertGreaterEqual(len(re.findall(rb"/Type\s*/Page\b", pdf)), 2)
        self.assertTrue(pdf.rstrip().endswith(b"%%EOF"))


class FakeAuthApiError(Exception):
    def __init__(self, message, status):
        super().__init__(message)
        self.status = status
        self.code = "invalid_credentials"


class FakeQuery:
    def __init__(self, client, table):
        self.client = client
        self.table_name = table
        self.action = "select"
        self.columns = "*"
        self.values = None
        self.filters = []
        self.sort = None
        self.row_limit = None
        self.row_range = None

    def select(self, columns="*", **kwargs):
        self.columns = columns
        return self

    def insert(self, values):
        self.action = "insert"
        self.values = values
        return self

    def update(self, values):
        self.action = "update"
        self.values = values
        return self

    def delete(self):
        self.action = "delete"
        return self

    def eq(self, column, value):
        self.filters.append((column, value))
        return self

    def in_(self, column, values):
        self.filters.append(("in", column, list(values)))
        return self

    def ilike(self, column, value):
        self.filters.append(("ilike", column, value.strip("%").lower()))
        return self

    def gte(self, column, value):
        self.filters.append(("gte", column, value))
        return self

    def lte(self, column, value):
        self.filters.append(("lte", column, value))
        return self

    def filter(self, column, operator, value):
        self.filters.append(("filter", column, operator, value))
        return self

    def order(self, column, desc=False):
        self.sort = (column, desc)
        return self

    def limit(self, count):
        self.row_limit = count
        return self

    def range(self, start, end):
        self.row_range = (start, end)
        return self

    def _matches(self, row):
        for filter_value in self.filters:
            if filter_value[0] == "in":
                _, column, values = filter_value
                if row.get(column) not in values:
                    return False
            elif filter_value[0] == "ilike":
                _, column, value = filter_value
                if value not in str(row.get(column) or "").lower():
                    return False
            elif filter_value[0] in {"gte", "lte"}:
                operator, column, value = filter_value
                row_value = row.get(column)
                if row_value is None:
                    return False
                if operator == "gte" and row_value < value:
                    return False
                if operator == "lte" and row_value > value:
                    return False
            elif filter_value[0] == "filter":
                _, column, operator, value = filter_value
                if operator == "not.is" and value == "null":
                    if row.get(column) is None:
                        return False
            else:
                column, value = filter_value
                if row.get(column) != value:
                    return False
        return True

    def execute(self):
        self.client.query_log.append({
            "table": self.table_name,
            "action": self.action,
            "columns": self.columns,
            "filters": list(self.filters),
        })
        rows = self.client.tables.setdefault(self.table_name, [])
        if self.action == "insert":
            inserted = []
            values = self.values if isinstance(self.values, list) else [self.values]
            for value in values:
                row = dict(value)
                row["id"] = self.client.next_ids.get(self.table_name, 0) + 1
                self.client.next_ids[self.table_name] = row["id"]
                if self.table_name == "payroll_periods":
                    row.setdefault("status", "draft")
                rows.append(row)
                inserted.append(dict(row))
            return SimpleNamespace(data=inserted)
        if self.action == "update":
            updated = []
            for row in rows:
                if self._matches(row):
                    row.update(self.values)
                    updated.append(row)
            return SimpleNamespace(data=[dict(row) for row in updated])
        if self.action == "delete":
            self.client.tables[self.table_name] = [
                row for row in rows if not self._matches(row)
            ]
            return SimpleNamespace(data=[])

        result = [dict(row) for row in rows if self._matches(row)]
        if self.sort:
            column, desc = self.sort
            result.sort(key=lambda row: row.get(column) or "", reverse=desc)
        if self.row_limit is not None:
            result = result[: self.row_limit]
        if self.row_range is not None:
            start, end = self.row_range
            result = result[start : end + 1]
        if (
            self.columns not in ("*",)
            and "driver:" not in self.columns
            and "vehicle:" not in self.columns
            and "truck:" not in self.columns
        ):
            selected = [column.strip() for column in self.columns.split(",")]
            result = [{key: row.get(key) for key in selected} for row in result]
        for row in result:
            if "driver:drivers(" in self.columns:
                driver = next(
                    (
                        item
                        for item in self.client.tables.get("drivers", [])
                        if item["id"] == row["driver_id"]
                    ),
                    None,
                )
                row["driver"] = {"name": driver["name"]} if driver else None
            if "truck:vehicles!" in self.columns or "vehicle:vehicles(" in self.columns:
                relation_name = "truck" if "truck:vehicles!" in self.columns else "vehicle"
                vehicle = next(
                    (
                        item
                        for item in self.client.tables.get("vehicles", [])
                        if item["id"] == row.get("truck_id", row.get("vehicle_id"))
                    ),
                    None,
                )
                if vehicle:
                    row[relation_name] = {
                        key: vehicle.get(key)
                        for key in ("plate_number", "make", "model")
                    }
                else:
                    row[relation_name] = None
            if "trailer:trailers(" in self.columns:
                trailer = next(
                    (
                        item
                        for item in self.client.tables.get("trailers", [])
                        if item["id"] == row.get("trailer_id")
                    ),
                    None,
                )
                row["trailer"] = (
                    {
                        key: trailer.get(key)
                        for key in ("plate_number", "pallet_capacity", "trailer_type", "status")
                    }
                    if trailer else None
                )
        return SimpleNamespace(data=result)


class FakeSupabaseClient:
    def __init__(self):
        self.tables = {
            "driver_pay_rates": [
                {"route_class": "short", "allowance": "200.00"},
                {"route_class": "long", "allowance": "900.00"},
            ],
        }
        self.next_ids = {}
        self.query_log = []

    def table(self, table_name):
        return FakeQuery(self, table_name)


class FakeStorage:
    def __init__(self):
        self.files = {}

    def from_(self, _bucket):
        return self

    def upload(self, path, file, _options):
        self.files[path] = file

    def download(self, path):
        return self.files[path]

    def remove(self, paths):
        for path in paths:
            self.files.pop(path, None)


class FakeCompletedTripQuery(FakeQuery):
    def execute(self):
        if self.action != "delete":
            response = super().execute()
            if self.action in {"insert", "update"}:
                for row in response.data or []:
                    departure = web_app.datetime.fromisoformat(row["departure_at"])
                    arrival = web_app.datetime.fromisoformat(row["arrival_at"])
                    row["duration_minutes"] = int(
                        (arrival - departure).total_seconds() // 60
                    )
                    for stored in self.client.tables[self.table_name]:
                        if stored.get("id") == row.get("id"):
                            stored["duration_minutes"] = row["duration_minutes"]
            return response
        self.client.query_log.append({
            "table": self.table_name,
            "action": self.action,
            "columns": self.columns,
            "filters": list(self.filters),
        })
        rows = self.client.tables.setdefault(self.table_name, [])
        deleted = [row for row in rows if self._matches(row)]
        self.client.tables[self.table_name] = [
            row for row in rows if not self._matches(row)
        ]
        return SimpleNamespace(data=[dict(row) for row in deleted])


class FakeCompletedTripClient(FakeSupabaseClient):
    def __init__(self, access_allowed=True):
        super().__init__()
        self.storage = FakeStorage()
        self.access_allowed = access_allowed
        self.rpc_calls = []

    def table(self, table_name):
        return FakeCompletedTripQuery(self, table_name)

    def rpc(self, function_name, _params=None):
        self.rpc_calls.append(function_name)
        return SimpleNamespace(
            execute=lambda: SimpleNamespace(data=self.access_allowed)
        )


class CompletedTripAccessTests(unittest.TestCase):
    def test_completed_trip_migration_tracks_public_transfer_idempotently(self):
        migration_path = os.path.join(
            os.path.dirname(__file__),
            "..",
            "Sql snippets",
            "supabase_completed_trips_migration.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()
        self.assertIn(
            "create table if not exists public.completed_trip_access_users",
            migration.lower(),
        )
        self.assertIn(
            "insert into public.completed_trip_access_users (user_id)",
            migration.lower(),
        )
        access_function = migration.lower().split(
            "create or replace function public.completed_trip_access_allowed()",
            1,
        )[1].split("$$;", 1)[0]
        self.assertIn("from public.completed_trip_access_users", access_function)
        self.assertNotIn("from public.completed_trip_access\n", access_function)
        self.assertIn(
            "add column if not exists completed_trip_id bigint",
            migration,
        )
        self.assertIn("trips_completed_trip_id_unique", migration)
        self.assertIn("reopen_finalized_payroll_for_trip_transfer", migration)
        self.assertIn("reopen_finalized_payroll_period", migration)
        self.assertIn("reopened_for_trip_transfer", migration)
        self.assertIn("delete from public.payroll_items", migration)
        self.assertIn("delete from public.payroll_summaries", migration)

    def test_payroll_reopen_endpoint_reopens_selected_period(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        csrf = self.authenticate(
            client,
            user_id="authorized-user-id",
            email="sceratoconcepts@gmail.com",
        )
        rpc_calls = []

        class PayrollReopenManager:
            class Client:
                def rpc(self, function_name, params):
                    rpc_calls.append((function_name, params))
                    return SimpleNamespace(
                        execute=lambda: SimpleNamespace(
                            data={"period": {
                                "id": 13,
                                "start_date": "2026-10-01",
                                "end_date": "2026-10-31",
                            }}
                        )
                    )

            client = Client()

            @staticmethod
            def _execute(query):
                return query.execute()

        with patch.object(
            web_app, "get_manager", return_value=PayrollReopenManager()
        ):
            response = client.post(
                "/api/payroll/reopen",
                json={"period_id": 13},
                headers={"X-CSRF-Token": csrf},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json["data"]["period"],
            {
                "id": 13,
                "start_date": "2026-10-01",
                "end_date": "2026-10-31",
            },
        )
        self.assertEqual(
            rpc_calls,
            [(
                "reopen_finalized_payroll_period",
                {
                    "p_period_id": 13,
                    "p_actor_id": "authorized-user-id",
                },
            )],
        )

    def test_completed_trip_catalog_load_becomes_readable_public_load_details(self):
        load = "CATALOG:" + json.dumps({
            "load_type": "FULLS",
            "pallet_quantity": 12,
            "items": [
                {"product_id": 7, "pallet_quantity": 12},
            ],
        })
        self.assertEqual(
            web_app._completed_trip_load_details(load),
            "FULLS · 12 pallets · Product #7 × 12 pallets",
        )

    def test_move_all_completed_trips_creates_public_trip_and_removes_private_source(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        csrf = self.authenticate(
            client,
            user_id="authorized-user-id",
            email="sceratoconcepts@gmail.com",
        )
        private_database = FakeCompletedTripClient()
        private_database.tables["completed_trips"] = [{
            "id": 7,
            "owner_id": "authorized-user-id",
            "ism_no": "TRIP-MOVE-7",
            "shipment_date": "2026-10-28",
            "origin": "Manila",
            "destination": "Baguio",
            "truck_plate": "TRUCK-7",
            "trailer_plate": "TRAILER-7",
            "driver": "Driver Seven",
            "load": "EMPTIES — 12 pallets",
            "trip_fuel": None,
            "time_in": "13:00:00",
            "time_out": "08:00:00",
            "fuel_allocation": None,
            "actual_fuel": None,
            "manifest_object_path": None,
            "fuel_receipt_object_path": None,
        }]
        public_database = FakeSupabaseClient()
        payroll_rpc_calls = []

        def reopen_payroll(_function_name, params):
            def execute():
                payroll_rpc_calls.append(params)
                return SimpleNamespace(
                    data={"periods": [{
                        "id": 13,
                        "start_date": "2026-10-01",
                        "end_date": "2026-10-31",
                    }]}
                )

            return SimpleNamespace(execute=execute)

        public_database.rpc = reopen_payroll

        class TransferManager:
            def __init__(self):
                self.client = public_database

            def list_vehicles(self):
                return [{"id": 10, "plate_number": "TRUCK-7"}]

            def list_drivers(self):
                return [{"id": 20, "name": "Driver Seven"}]

            def list_trailers(self):
                return [{"id": 30, "plate_number": "TRAILER-7"}]

            def add_trip(self, **values):
                response = (
                    self.client.table("trips")
                    .insert({
                        "completed_trip_id": values["completed_trip_id"],
                        "ism_no": values["ism_no"],
                        "vehicle_id": values["vehicle_id"],
                        "driver_id": values["driver_id"],
                        "trailer_id": values["trailer_id"],
                        "load_details": values["load_details"],
                    })
                    .select("*")
                    .execute()
                )
                return response.data[0]

        transfer_manager = TransferManager()
        with patch.object(
            web_app,
            "_completed_trip_request_owner",
            return_value=("authorized-user-id", None),
        ), patch.object(
            web_app, "get_dispatch_client", return_value=private_database
        ), patch.object(
            web_app, "get_manager", return_value=transfer_manager
        ):
            response = client.post(
                "/api/completed-trips/move-to-trips",
                headers={"X-CSRF-Token": csrf},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["data"]["moved_count"], 1)
        self.assertEqual(response.json["data"]["failed_count"], 0)
        public_trip = public_database.tables["trips"][0]
        self.assertEqual(public_trip["completed_trip_id"], 7)
        self.assertEqual(public_trip["ism_no"], "TRIP-MOVE-7")
        self.assertEqual(public_trip["vehicle_id"], 10)
        self.assertEqual(public_trip["driver_id"], 20)
        self.assertEqual(public_trip["trailer_id"], 30)
        self.assertEqual(public_trip["load_details"], "EMPTIES — 12 pallets")
        self.assertEqual(
            response.json["data"]["reopened_payroll_periods"],
            [{"id": 13, "start_date": "2026-10-01", "end_date": "2026-10-31"}],
        )
        self.assertEqual(
            payroll_rpc_calls,
            [{
                "p_trip_id": public_trip["id"],
                "p_trip_date": "2026-10-28",
                "p_actor_id": "authorized-user-id",
            }],
        )
        self.assertEqual(private_database.tables["completed_trips"], [])

    def test_move_all_reopens_payroll_for_already_transferred_trips(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        csrf = self.authenticate(
            client,
            user_id="authorized-user-id",
            email="sceratoconcepts@gmail.com",
        )
        private_database = FakeCompletedTripClient()
        public_database = FakeSupabaseClient()
        public_database.tables["trips"] = [{
            "id": 41,
            "shipment_date": "2026-10-28",
            "completed_trip_id": 7,
        }]
        payroll_rpc_calls = []

        def reopen_payroll(_function_name, params):
            def execute():
                payroll_rpc_calls.append(params)
                return SimpleNamespace(
                    data={"periods": [{
                        "id": 13,
                        "start_date": "2026-10-01",
                        "end_date": "2026-10-31",
                    }]}
                )

            return SimpleNamespace(execute=execute)

        public_database.rpc = reopen_payroll

        class TransferManager:
            def __init__(self):
                self.client = public_database

            def list_vehicles(self):
                return []

            def list_drivers(self):
                return []

            def list_trailers(self):
                return []

        with patch.object(
            web_app,
            "_completed_trip_request_owner",
            return_value=("authorized-user-id", None),
        ), patch.object(
            web_app, "get_dispatch_client", return_value=private_database
        ), patch.object(
            web_app, "get_manager", return_value=TransferManager()
        ):
            response = client.post(
                "/api/completed-trips/move-to-trips",
                headers={"X-CSRF-Token": csrf},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["data"]["moved_count"], 0)
        self.assertEqual(
            response.json["data"]["reopened_payroll_periods"],
            [{"id": 13, "start_date": "2026-10-01", "end_date": "2026-10-31"}],
        )
        self.assertEqual(
            payroll_rpc_calls,
            [{
                "p_trip_id": 41,
                "p_trip_date": "2026-10-28",
                "p_actor_id": "authorized-user-id",
            }],
        )

    def test_completed_trip_load_accepts_catalog_selection_serialization(self):
        load = "CATALOG:" + json.dumps({
            "load_type": "FULLS",
            "pallet_quantity": 60,
            "items": [
                {"product_id": product_id, "pallet_quantity": 1}
                for product_id in range(1, 61)
            ],
        })
        self.assertGreater(len(load), 500)
        payload = web_app._completed_trip_payload({
            "ism_no": "TRIP-CATALOG",
            "shipment_date": "2026-10-28",
            "origin": "Manila",
            "destination": "Baguio",
            "load": load,
        })
        self.assertEqual(payload["load"], load)
    def authenticate(self, client, *, user_id, email, verified=True, dispatcher=False):
        auth_client = FakeAuthClient()
        auth_client.user.id = user_id
        auth_client.user.email = email
        auth_client.user.email_confirmed_at = "2026-10-01T00:00:00Z" if verified else None
        if dispatcher:
            auth_client.user.user_metadata = {"role": "dispatcher"}
        patcher = patch.object(web_app, "get_auth_client", return_value=auth_client)
        patcher.start()
        self.addCleanup(patcher.stop)
        csrf = client.get("/api/auth/csrf").json["csrf_token"]
        login = client.post(
            "/api/auth/login",
            json={"email": "fleet@example.com", "password": "correct-password"},
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(login.status_code, 200)
        with client.session_transaction() as browser_session:
            return browser_session["csrf_token"]

    def test_feature_rejects_anonymous_and_other_accounts_even_with_spoofed_identity(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.assertEqual(client.get("/api/completed-trips").status_code, 401)

        csrf = self.authenticate(
            client,
            user_id="another-user-id",
            email="another@example.com",
            dispatcher=True,
        )
        with patch.object(web_app, "get_dispatch_client") as dispatch_client:
            response = client.post(
                "/api/completed-trips",
                json={
                    "email": "sceratoconcepts@gmail.com",
                    "user_id": "authorized-user-id",
                    "owner_id": "authorized-user-id",
                    "title": "Spoofed trip",
                },
                headers={"X-CSRF-Token": csrf},
            )
        self.assertEqual(response.status_code, 403)
        dispatch_client.assert_not_called()

    def test_verified_target_user_requires_database_bound_identity(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.authenticate(
            client,
            user_id="authorized-user-id",
            email="sceratoconcepts@gmail.com",
        )
        database = FakeCompletedTripClient(access_allowed=False)
        with patch.object(web_app, "get_dispatch_client", return_value=database):
            denied = client.get("/api/completed-trips")
        self.assertEqual(denied.status_code, 503)
        self.assertIn("Re-run", denied.json["error"])
        self.assertEqual(database.rpc_calls, ["completed_trip_access_allowed"])

    def test_completed_trip_access_check_accepts_scalar_function_response_shapes(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.authenticate(
            client,
            user_id="authorized-user-id",
            email="sceratoconcepts@gmail.com",
        )
        for result in (
            True,
            [True],
            {"completed_trip_access_allowed": True},
        ):
            database = FakeCompletedTripClient(access_allowed=result)
            with patch.object(web_app, "get_dispatch_client", return_value=database):
                response = client.get("/api/auth/me")
            self.assertTrue(response.json["user"]["can_add_completed_trip"])

    def test_only_verified_target_receives_feature_access_flag(self):
        web_app.app.config["TESTING"] = True
        target_client = web_app.app.test_client()
        self.authenticate(
            target_client,
            user_id="authorized-user-id",
            email="sceratoconcepts@gmail.com",
        )
        database = FakeCompletedTripClient(access_allowed=True)
        with patch.object(web_app, "get_dispatch_client", return_value=database):
            target_user = target_client.get("/api/auth/me").json["user"]
        self.assertTrue(target_user["can_add_completed_trip"])

        other_client = web_app.app.test_client()
        self.authenticate(
            other_client,
            user_id="another-user-id",
            email="another@example.com",
        )
        with patch.object(web_app, "get_dispatch_client") as dispatch_client:
            other_user = other_client.get("/api/auth/me").json["user"]
        self.assertFalse(other_user["can_add_completed_trip"])
        dispatch_client.assert_not_called()

        app_js_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "app.js"
        )
        index_path = os.path.join(
            os.path.dirname(__file__), "..", "static", "index.html"
        )
        with open(app_js_path, encoding="utf-8") as app_js_file:
            app_js = app_js_file.read()
        with open(index_path, encoding="utf-8") as index_file:
            index_html = index_file.read()
        self.assertIn("state.data?.user?.can_add_completed_trip !== true", app_js)
        self.assertIn(
            'const canEdit = state.data?.user?.role === "administrator";',
            app_js,
        )
        self.assertNotIn("Add a Completed Trip", index_html)
        render_body = app_js.split("function render() {", 1)[1].split(
            "const dispatchDepartureForm", 1
        )[0]
        self.assertLess(
            render_body.index("state.page = location.hash"),
            render_body.index('state.page === "completed-trips"'),
        )

    def test_admin_can_create_read_edit_and_delete_only_owned_records(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        csrf = self.authenticate(
            client,
            user_id="authorized-user-id",
            email="sceratoconcepts@gmail.com",
        )
        database = FakeCompletedTripClient()
        database.tables["completed_trips"] = [{
            "id": 91,
            "owner_id": "different-user-id",
            "title": "Private record",
            "starting_location": "A",
            "destination": "B",
            "departure_at": "2026-10-01T08:00:00+08:00",
            "arrival_at": "2026-10-01T09:00:00+08:00",
            "distance": 1,
            "distance_unit": "km",
            "duration_minutes": 60,
            "transportation_type": "car",
            "notes": None,
        }]
        payload = {
            "ism_no": "TRIP-001",
            "shipment_date": "2026-10-28",
            "origin": "Manila",
            "destination": "Baguio",
            "route_number": "9",
            "truck_plate": "ABC123",
            "trailer_plate": "TR-1",
            "pallet_capacity": "46",
            "trip_rate": "14000.00",
            "fuel_allocation": "",
            "actual_fuel": "9817.50",
            "time_in": "13:30",
            "time_out": "08:00",
            "load": "EMPTIES — 46 pallets",
            "driver": "Sample Driver",
            "trip_fuel": "Diesel",
            "owner_id": "different-user-id",
            "user_id": "different-user-id",
            "email": "different@example.com",
        }
        with patch.object(
            web_app, "_completed_trip_access_state", return_value=(True, None)
        ), patch.object(web_app, "get_dispatch_client", return_value=database):
            created = client.post(
                "/api/completed-trips",
                json=payload,
                headers={"X-CSRF-Token": csrf},
            )
            trip_id = created.json["data"]["id"]
            listing = client.get("/api/completed-trips")
            details = client.get(f"/api/completed-trips/{trip_id}")
            updated = client.patch(
                f"/api/completed-trips/{trip_id}",
                json={**payload, "ism_no": "TRIP-002"},
                headers={"X-CSRF-Token": csrf},
            )
            other_read = client.get("/api/completed-trips/91")
            other_edit = client.patch(
                "/api/completed-trips/91",
                json=payload,
                headers={"X-CSRF-Token": csrf},
            )
            other_delete = client.delete(
                "/api/completed-trips/91",
                headers={"X-CSRF-Token": csrf},
            )
            deleted = client.delete(
                f"/api/completed-trips/{trip_id}",
                headers={"X-CSRF-Token": csrf},
            )

        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json["data"]["owner_id"], "authorized-user-id")
        self.assertEqual(created.json["data"]["duration_minutes"], 330)
        self.assertEqual(created.json["data"]["ism_no"], "TRIP-001")
        self.assertEqual(created.json["data"]["route_number"], 9)
        self.assertEqual(created.json["data"]["trip_rate"], 14000)
        self.assertEqual(listing.status_code, 200)
        self.assertEqual([row["id"] for row in listing.json["data"]], [trip_id])
        self.assertEqual(details.status_code, 200)
        self.assertEqual(updated.json["data"]["ism_no"], "TRIP-002")
        self.assertEqual(other_read.status_code, 404)
        self.assertEqual(other_edit.status_code, 404)
        self.assertEqual(other_delete.status_code, 404)
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(
            [row["id"] for row in database.tables["completed_trips"]],
            [91],
        )

    def test_dispatcher_cannot_edit_completed_trip(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        csrf = self.authenticate(
            client,
            user_id="authorized-user-id",
            email="sceratoconcepts@gmail.com",
            dispatcher=True,
        )
        database = FakeCompletedTripClient()
        database.tables["completed_trips"] = [{
            "id": 91,
            "owner_id": "authorized-user-id",
            "ism_no": "TRIP-001",
        }]

        with patch.object(
            web_app, "_completed_trip_access_state", return_value=(True, None)
        ), patch.object(web_app, "get_dispatch_client", return_value=database):
            response = client.patch(
                "/api/completed-trips/91",
                json={"ism_no": "TRIP-002"},
                headers={"X-CSRF-Token": csrf},
            )

        self.assertEqual(response.status_code, 403)
        self.assertIn("Only administrators", response.json["error"])
        self.assertEqual(database.query_log, [])

    def test_arrival_before_departure_and_unverified_target_are_denied(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        csrf = self.authenticate(
            client,
            user_id="authorized-user-id",
            email="sceratoconcepts@gmail.com",
            verified=False,
        )
        with patch.object(web_app, "get_dispatch_client") as dispatch_client:
            response = client.post(
                "/api/completed-trips",
                json={
                    "ism_no": "INVALID",
                    "shipment_date": "2026-10-29",
                    "origin": "A",
                    "destination": "B",
                    "time_out": "10:00",
                    "time_in": "09:00",
                },
                headers={"X-CSRF-Token": csrf},
            )
        self.assertEqual(response.status_code, 403)
        dispatch_client.assert_not_called()

    def test_arrival_before_departure_is_rejected_server_side(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        csrf = self.authenticate(
            client,
            user_id="authorized-user-id",
            email="sceratoconcepts@gmail.com",
        )
        with patch.object(
            web_app, "_completed_trip_access_state", return_value=(True, None)
        ):
            response = client.post(
                "/api/completed-trips",
                json={
                    "ism_no": "INVALID",
                    "shipment_date": "2026-10-29",
                    "origin": "A",
                    "destination": "B",
                    "time_out": "25:00",
                    "time_in": "09:00",
                },
                headers={"X-CSRF-Token": csrf},
            )
        self.assertEqual(response.status_code, 400)
        self.assertIn("valid time", response.json["error"])

    def test_logout_removes_private_trip_api_access(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        csrf = self.authenticate(
            client,
            user_id="authorized-user-id",
            email="sceratoconcepts@gmail.com",
        )
        logout = client.post(
            "/api/auth/logout",
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(logout.status_code, 200)
        self.assertEqual(client.get("/api/completed-trips").status_code, 401)

    def test_migration_binds_email_to_uid_and_applies_owner_rls(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..", "supabase_completed_trips_migration.sql"
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read().lower()
        self.assertIn("email_confirmed_at is not null", migration)
        self.assertIn("user_id = auth.uid()", migration)
        self.assertIn("owner_id = (select auth.uid())", migration)
        for field in (
            "ism_no", "shipment_date", "origin", "route_number", "truck_plate",
            "trailer_plate", "pallet_capacity", "trip_rate", "fuel_allocation",
            "actual_fuel", "time_in", "time_out", "load", "driver", "trip_fuel",
            "manifest_object_path", "fuel_receipt_object_path",
        ):
            self.assertIn(f"add column if not exists {field}", migration)
        self.assertIn(
            "alter table public.completed_trip_access no force row level security",
            migration,
        )
        self.assertIn("enable row level security", migration)
        self.assertIn("completed_trip_attachment_select", migration)


class FakeAuthClient:
    def __init__(self):
        self.auth = self
        self.user = SimpleNamespace(id="auth-user-1", email="fleet@example.com")
        self.auth_session = SimpleNamespace(
            access_token="valid-access-token",
            refresh_token="valid-refresh-token",
            expires_in=3600,
        )

    def sign_in_with_password(self, credentials):
        if credentials != {"email": "fleet@example.com", "password": "correct-password"}:
            raise FakeAuthApiError("Invalid credentials", 400)
        return SimpleNamespace(session=self.auth_session, user=self.user)

    def get_user(self, access_token):
        if access_token != self.auth_session.access_token:
            raise ValueError("Expired access token")
        return SimpleNamespace(user=self.user)

    def refresh_session(self, refresh_token):
        if refresh_token != self.auth_session.refresh_token:
            raise ValueError("Invalid refresh token")
        return SimpleNamespace(session=self.auth_session, user=self.user)

class TireMonitoringTests(unittest.TestCase):
    def test_tire_date_and_percentage_validation(self):
        self.assertEqual(web_app._tire_date("2026-10-19", "date_installed", True), "2026-10-19")
        with self.assertRaisesRegex(ValueError, "valid date"):
            web_app._tire_date("19/10/2026", "date_installed", True)
        self.assertEqual(web_app._tire_lifespan_percent({"remaining_lifespan_pct": "82.5"}), 82.5)
        with self.assertRaisesRegex(ValueError, "percentage between 0 and 100"):
            web_app._tire_lifespan_percent({"remaining_lifespan_pct": 101})

    def test_tire_api_rejects_invalid_pagination_and_install_dates(self):
        with patch.dict(
            web_app.app.config, {"TESTING": True, "TEST_AUTH_BYPASS": True}
        ), patch.object(web_app, "get_manager", return_value=SimpleNamespace()):
            client = web_app.app.test_client()
            invalid_page = client.get("/api/tires?page=0")
            self.assertEqual(invalid_page.status_code, 400)

            with client.session_transaction() as browser_session:
                browser_session["csrf_token"] = "test-csrf"
                browser_session["user_id"] = "test-user"
            invalid_date = client.post(
                "/api/tires",
                json={
                    "asset_type": "truck",
                    "vehicle_id": 1,
                    "brand": "Test",
                    "size": "11R22.5",
                    "tire_type": "Steer",
                    "date_installed": "not-a-date",
                },
                headers={"X-CSRF-Token": "test-csrf"},
            )
            self.assertEqual(invalid_date.status_code, 400)
            self.assertIn("valid date", invalid_date.json["error"])

            invalid_percentage = client.post(
                "/api/tires",
                json={
                    "asset_type": "truck",
                    "vehicle_id": 1,
                    "brand": "Test",
                    "size": "11R22.5",
                    "tire_type": "Steer",
                    "date_installed": "2026-10-19",
                    "remaining_lifespan_pct": 101,
                },
                headers={"X-CSRF-Token": "test-csrf"},
            )
            self.assertEqual(invalid_percentage.status_code, 400)
            self.assertIn("percentage between 0 and 100", invalid_percentage.json["error"])

    def test_tire_export_returns_formatted_excel_workbook(self):
        manager = FleetManager(client=FakeSupabaseClient())
        manager.client.tables["tire_monitoring_sheet"] = [{
            "id": 10,
            "reference_no": "TIR-00000010",
            "asset_type": "truck",
            "plate_number": "UHZ 217",
            "brand": "SUN LIFE",
            "size": "11R22.5",
            "tire_type": "TUBELESS",
            "serial_no": "MOCK-UHZ217-SUNLIFE-001",
            "supplier": None,
            "date_installed": "2026-09-08",
            "date_replaced": None,
            "remaining_lifespan_pct": 100,
            "reason": None,
            "remarks": "SAMPLE DATA",
            "status": "installed",
        }]
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "get_manager", return_value=manager):
            response = web_app.app.test_client().get("/api/tires?export=xlsx")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.mimetype,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        self.assertIn("tire-monitoring.xlsx", response.headers["Content-Disposition"])
        workbook = load_workbook(BytesIO(response.data), data_only=True)
        assert_excel_report_branding(self, workbook)
        sheet = workbook["Tire Monitoring"]
        self.assertEqual(sheet["A4"].value, "Reference No.")
        self.assertEqual(sheet["A5"].value, "TIR-00000010")
        self.assertEqual(sheet["C5"].value, "UHZ 217")
        self.assertEqual(sheet["K5"].value, 100)
        self.assertEqual(sheet["N5"].value, "installed")
        self.assertTrue(sheet.freeze_panes == "A5")
        self.assertEqual(len(sheet.tables), 1)

    def test_tire_mock_data_sql_is_idempotent_and_uses_existing_truck(self):
        sample_path = os.path.join(
            os.path.dirname(__file__),
            "..",
            "Sql snippets",
            "supabase_tire_monitoring_mock_data.sql",
        )
        with open(sample_path, encoding="utf-8") as sample_file:
            sample_sql = sample_file.read()

        self.assertIn("public.tire_monitoring", sample_sql)
        self.assertIn("public.vehicles", sample_sql)
        self.assertIn("MOCK-UHZ217-SUNLIFE-001", sample_sql)
        self.assertIn("where not exists", sample_sql.lower())

    def test_dispatchers_cannot_replace_or_remove_tire_records(self):
        with patch.dict(
            web_app.app.config, {"TESTING": True, "TEST_AUTH_BYPASS": True}
        ), patch.object(web_app, "_is_dispatcher", return_value=True):
            client = web_app.app.test_client()
            with client.session_transaction() as browser_session:
                browser_session["csrf_token"] = "test-csrf"
                browser_session["user_id"] = "test-user"

            for action in ("replace", "remove"):
                response = client.post(
                    f"/api/tires/12/{action}",
                    json={},
                    headers={"X-CSRF-Token": "test-csrf"},
                )
                self.assertEqual(response.status_code, 403)

    def test_tire_migration_preserves_history_and_enforces_asset_and_role_rules(self):
        migration_path = os.path.join(
            os.path.dirname(__file__), "..", "supabase_tire_monitoring_migration.sql"
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read().lower()

        self.assertIn("create table if not exists public.tire_monitoring", migration)
        self.assertIn("references public.vehicles(id) on delete restrict", migration)
        self.assertIn("references public.trailers(id) on delete restrict", migration)
        self.assertIn("tire_monitoring_asset_assignment_check", migration)
        self.assertIn("tire_monitoring_lifecycle_check", migration)
        self.assertIn("remaining_lifespan_pct numeric(5, 2) not null default 100", migration)
        self.assertIn("check (remaining_lifespan_pct between 0 and 100)", migration)
        self.assertIn("create table if not exists public.tire_monitoring_history", migration)
        self.assertIn("create policy tire_monitoring_dispatcher_select", migration)
        self.assertIn("created_by = (select auth.uid())", migration)
        self.assertIn("create or replace function public.replace_tire_monitoring", migration)
        self.assertIn("replaces_tire_id bigint references public.tire_monitoring(id)", migration)
        self.assertIn("add column if not exists replaces_tire_id bigint", migration)
        self.assertLess(
            migration.index("add column if not exists replaces_tire_id bigint"),
            migration.index("on public.tire_monitoring (replaces_tire_id)"),
        )
        self.assertIn(
            "add column if not exists remaining_lifespan_pct numeric(5, 2) not null default 100",
            migration,
        )
        view_definition = migration.split(
            "create or replace view public.tire_monitoring_sheet", 1
        )[1].split("create or replace function public.get_tire_monitoring_summary", 1)[0]
        self.assertNotIn("tire.*", view_definition)
        self.assertLess(
            view_definition.index("null::integer as expected_lifespan_days"),
            view_definition.index("tire.reason"),
        )
        self.assertLess(
            view_definition.index("as plate_number"),
            view_definition.index("tire.remaining_lifespan_pct::numeric as remaining_lifespan_pct"),
        )
        self.assertLess(
            view_definition.index("tire.remaining_lifespan_pct::numeric as remaining_lifespan_pct"),
            view_definition.index("tire.replaces_tire_id"),
        )
        self.assertIn("btrim(p_brand), btrim(p_size), btrim(p_tire_type), old_tire.id", migration)
        self.assertNotIn("drop table", migration)


class FleetManagerTests(unittest.TestCase):
    def setUp(self):
        self.client = FakeSupabaseClient()
        self.manager = FleetManager(client=self.client)

    def test_trailer_without_capacity_is_reviewed_and_cannot_resolve_trip_rate(self):
        self.configure_davao_plas_routes()
        truck = self.manager.add_vehicle("NO-CAP-TRUCK", "Hino", "300", 2024)
        trailer = self.manager.add_trailer(
            "NO-CAP-TRAILER",
            year_model=2007,
            make_model="0",
            mv_file_no="1244-00000043278",
            engine_no="NA",
            chassis_no="LTOX111010-048C",
        )
        driver = self.manager.add_driver("No Capacity Driver", "NO-CAP-DL")

        self.assertIsNone(trailer["pallet_capacity"])
        self.assertTrue(trailer["capacity_review_required"])
        with self.assertRaisesRegex(FleetManagementError, "valid pallet capacity"):
            self.manager.add_trip(
                truck["id"], driver["id"], "DAV1 to PLAS", 0, 0,
                origin="DAV1", destination="PLAS",
                require_truck_rate=True, trailer_id=trailer["id"],
            )

    def configure_route(self, route_number, origin, destination, route_pair, rates):
        route_id = route_number
        self.client.tables.setdefault("truck_routes", []).append({
            "id": route_id,
            "route_number": route_number,
            "origin_code": origin,
            "destination_code": destination,
            "origin_name": origin,
            "destination_name": destination,
            "route_pair": route_pair,
            "active": True,
        })
        route_rates = self.client.tables.setdefault("truck_route_rates", [])
        for capacity, amount in rates.items():
            route_rates.append({
                "id": len(route_rates) + 1,
                "route_id": route_id,
                "origin_code": origin,
                "destination_code": destination,
                "pallet_capacity": capacity,
                "hauling_rate": amount,
                "active": True,
            })

    def configure_davao_plas_routes(self):
        self.configure_route(3, "DAV1", "PLAS", "DAV1 ↔ PLAS", {36: "1847.00", 46: "2300.00"})
        self.configure_route(2, "DAV1", "DAV2", "DAV2 ↔ DAV1", {36: None, 46: "2300.00"})
        self.configure_route(11, "PLAS", "DAV2", "DAV2 ↔ PLAS", {36: "1847.00", 46: "2200.00"})
        self.configure_route(7, "GENSAN", "DAV2", "GENSAN ↔ DAV2", {36: "11000.00", 46: "14000.00"})

    def configure_all_routes(self):
        route_records = [
            (1, "DAV1", "GENSAN", "GENSAN ↔ DAV1", "12284.85", "15500.00"),
            (2, "DAV1", "DAV2", "DAV2 ↔ DAV1", None, "2300.00"),
            (3, "DAV1", "PLAS", "DAV1 ↔ PLAS", "1847.00", "2300.00"),
            (4, "DAV2", "GENSAN", "GENSAN ↔ DAV2", "11000.00", "14000.00"),
            (5, "DAV2", "DAV1", "DAV2 ↔ DAV1", None, "2300.00"),
            (6, "DAV2", "PLAS", "DAV2 ↔ PLAS", "1847.00", "2200.00"),
            (7, "GENSAN", "DAV2", "GENSAN ↔ DAV2", "11000.00", "14000.00"),
            (8, "GENSAN", "DAV1", "GENSAN ↔ DAV1", "12268.90", "15500.00"),
            (9, "GENSAN", "PLAS", "GENSAN ↔ PLAS", "11000.00", "14000.00"),
            (10, "PLAS", "GENSAN", "GENSAN ↔ PLAS", "11000.00", "14000.00"),
            (11, "PLAS", "DAV2", "DAV2 ↔ PLAS", "1847.00", "2200.00"),
            (12, "PLAS", "DAV1", "DAV1 ↔ PLAS", "1847.00", "2300.00"),
        ]
        for number, origin, destination, pair, rate36, rate46 in route_records:
            self.configure_route(
                number,
                origin,
                destination,
                pair,
                {36: rate36, 46: rate46},
            )

    def test_approved_dav2_plas_50_pallet_rate_allows_trip_save(self):
        self.configure_route(
            6, "DAV2", "PLAS", "DAV2 ↔ PLAS", {50: "3055.50"}
        )
        truck = self.manager.add_vehicle("RATE-50-TRUCK", "Hino", "300", 2024)
        trailer = self.manager.add_trailer("RATE-50-TRAILER", 50)
        driver = self.manager.add_driver("50 Pallet Driver", "RATE-50-DL")

        trip = self.manager.add_trip(
            truck["id"], driver["id"], "DAV2 to PLAS", 0, 0,
            origin="DAV2", destination="PLAS", require_truck_rate=True,
            trailer_id=trailer["id"],
        )

        self.assertEqual(trip["pallet_capacity"], 50)
        self.assertEqual(trip["truck_route_rate"], "3055.50")
        self.assertFalse(trip["trip_rate_review_required"])

        migration_path = os.path.join(
            os.path.dirname(__file__), "..", "Sql snippets",
            "supabase_dav2_plas_50_pallet_rate_migration.sql",
        )
        with open(migration_path, encoding="utf-8") as migration_file:
            migration = migration_file.read()
        self.assertIn("'DAV2'", migration)
        self.assertIn("'PLAS'", migration)
        self.assertIn("    50,\n    3055.50,", migration)
        self.assertIn("on conflict (origin_code, destination_code, pallet_capacity)", migration)
        self.assertIn("with matching_trips as", migration)
        self.assertIn("coalesce(trip.pallet_capacity, trailer.pallet_capacity) = 50", migration)
        self.assertIn("trip.truck_route_rate is null", migration)
        self.assertIn("truck_route_rate = matching.hauling_rate", migration)

    def test_all_directional_routes_resolve_capacity_specific_rates(self):
        self.configure_all_routes()
        self.assertEqual(len(self.manager.list_truck_routes()), 12)
        self.assertEqual(len(self.manager.list_truck_route_rates()), 24)
        expected = {
            ("DAV1", "GENSAN", 36): "12284.85",
            ("DAV1", "GENSAN", 46): "15500.00",
            ("DAV1", "DAV2", 36): None,
            ("DAV1", "DAV2", 46): "2300.00",
            ("DAV1", "PLAS", 36): "1847.00",
            ("DAV1", "PLAS", 46): "2300.00",
            ("DAV2", "GENSAN", 36): "11000.00",
            ("DAV2", "GENSAN", 46): "14000.00",
            ("DAV2", "DAV1", 36): None,
            ("DAV2", "DAV1", 46): "2300.00",
            ("DAV2", "PLAS", 36): "1847.00",
            ("DAV2", "PLAS", 46): "2200.00",
            ("GENSAN", "DAV2", 36): "11000.00",
            ("GENSAN", "DAV2", 46): "14000.00",
            ("GENSAN", "DAV1", 36): "12268.90",
            ("GENSAN", "DAV1", 46): "15500.00",
            ("GENSAN", "PLAS", 36): "11000.00",
            ("GENSAN", "PLAS", 46): "14000.00",
            ("PLAS", "GENSAN", 36): "11000.00",
            ("PLAS", "GENSAN", 46): "14000.00",
            ("PLAS", "DAV2", 36): "1847.00",
            ("PLAS", "DAV2", 46): "2200.00",
            ("PLAS", "DAV1", 36): "1847.00",
            ("PLAS", "DAV1", 46): "2300.00",
        }
        for key, expected_rate in expected.items():
            with self.subTest(route=key):
                result = self.manager.resolve_truck_route_rate(*key[:2], key[2])
                self.assertEqual(
                    str(result) if result is not None else None,
                    expected_rate,
                )

    def test_new_trip_requires_a_configured_rate_and_snapshots_it(self):
        self.configure_all_routes()
        truck = self.manager.add_vehicle("RATE-TRUCK", "Toyota", "Hiace", 2024)
        second_truck = self.manager.add_vehicle("RATE-TRUCK-2", "Hino", "300", 2023)
        trailer = self.manager.add_trailer("RATE-TRAILER-36", 36)
        driver = self.manager.add_driver("Rate Driver", "RATE-DL")
        with self.assertRaisesRegex(FleetManagementError, "Rate not configured"):
            self.manager.add_trip(
                truck["id"], driver["id"], "DAV1 to DAV2", 0, 0,
                origin="DAV1", destination="DAV2", require_truck_rate=True,
                trailer_id=trailer["id"],
            )
        self.assertEqual(self.client.tables.get("trips", []), [])

        self.manager.update_trailer(
            trailer["id"],
            {
                "plate_number": "RATE-TRAILER-36",
                "pallet_capacity": 46,
                "trailer_type": None,
                "status": "active",
                "remarks": None,
            },
        )
        trip = self.manager.add_trip(
            truck["id"], driver["id"], "DAV1 to DAV2", 0, 0,
            origin="DAV1", destination="DAV2", require_truck_rate=True,
            trailer_id=trailer["id"],
        )
        self.assertEqual(trip["route_number"], 2)
        self.assertEqual(trip["route_pair"], "DAV2 ↔ DAV1")
        self.assertEqual(trip["pallet_capacity"], 46)
        self.assertEqual(trip["truck_route_rate"], "2300.00")
        self.assertFalse(trip["trip_rate_review_required"])
        trip_details = self.manager.get_trip(trip["id"])
        self.assertEqual(trip_details["truck_plate_number"], "RATE-TRUCK")

        rate_row = next(
            row for row in self.client.tables["truck_route_rates"]
            if row["origin_code"] == "DAV1"
            and row["destination_code"] == "DAV2"
            and row["pallet_capacity"] == 46
        )
        rate_row["hauling_rate"] = "2700.00"
        updated = self.manager.update_trip(
            trip["id"],
            {
                "ism_no": None,
                "shipment_date": "2026-10-09",
                "time_in": None,
                "time_out": None,
                "origin": "DAV1",
                "destination": "DAV2",
                "vehicle_id": second_truck["id"],
                "truck_id": second_truck["id"],
                "trailer_id": trailer["id"],
                "driver_id": driver["id"],
                "load_details": None,
                "trip_fuel": None,
                "notes": "Date-only change",
                "route": "DAV1 to DAV2",
            },
            edited_by="admin",
            editor_email=None,
        )
        self.assertEqual(updated["truck_route_rate"], "2300.00")
        self.assertEqual(updated["pallet_capacity"], 46)
        self.assertEqual(updated["truck_id"], second_truck["id"])
        next(
            row for row in self.client.tables["vehicles"]
            if row["id"] == second_truck["id"]
        )["status"] = "maintenance"
        unchanged_assignment = self.manager.update_trip(
            trip["id"],
            {
                "ism_no": None,
                "shipment_date": "2026-10-10",
                "time_in": None,
                "time_out": None,
                "origin": "DAV1",
                "destination": "DAV2",
                "vehicle_id": second_truck["id"],
                "truck_id": second_truck["id"],
                "trailer_id": trailer["id"],
                "driver_id": driver["id"],
                "load_details": None,
                "trip_fuel": None,
                "notes": "Inactive truck history only",
                "route": "DAV1 to DAV2",
            },
            edited_by="admin",
            editor_email=None,
        )
        self.assertEqual(unchanged_assignment["truck_route_rate"], "2300.00")
        self.manager.update_trailer(
            trailer["id"],
            {
                "plate_number": "RATE-TRAILER-36",
                "pallet_capacity": 36,
                "trailer_type": None,
                "status": "active",
                "remarks": None,
            },
        )
        self.assertEqual(self.manager.list_trips()[0]["pallet_capacity"], 46)
        self.manager.update_trailer(
            trailer["id"],
            {
                "plate_number": "RATE-TRAILER-36",
                "pallet_capacity": 46,
                "trailer_type": None,
                "status": "active",
                "remarks": None,
            },
        )

        rerouted = self.manager.update_trip(
            trip["id"],
            {
                "ism_no": None,
                "shipment_date": "2026-10-09",
                "time_in": None,
                "time_out": None,
                "origin": "DAV2",
                "destination": "PLAS",
                "vehicle_id": truck["id"],
                "truck_id": truck["id"],
                "trailer_id": trailer["id"],
                "driver_id": driver["id"],
                "load_details": None,
                "trip_fuel": None,
                "notes": None,
                "route": "DAV2 to PLAS",
            },
            edited_by="admin",
            editor_email=None,
        )
        self.assertEqual(rerouted["route_number"], 6)
        self.assertEqual(rerouted["truck_route_rate"], "2200.00")

        trailer_36 = self.manager.add_trailer("RATE-TRAILER-ALT", 36)
        reassigned = self.manager.update_trip(
            trip["id"],
            {
                "ism_no": None,
                "shipment_date": "2026-10-09",
                "time_in": None,
                "time_out": None,
                "origin": "DAV2",
                "destination": "PLAS",
                "vehicle_id": truck["id"],
                "truck_id": truck["id"],
                "trailer_id": trailer_36["id"],
                "driver_id": driver["id"],
                "load_details": None,
                "trip_fuel": None,
                "notes": None,
                "route": "DAV2 to PLAS",
            },
            edited_by="admin",
            editor_email=None,
        )
        self.assertEqual(reassigned["pallet_capacity"], 36)
        self.assertEqual(reassigned["truck_route_rate"], "1847.00")

    def test_trip_edit_saves_fuel_details_only_to_fuel_logs(self):
        truck = self.manager.add_vehicle("FUEL-EDIT-TRUCK", "Toyota", "Hiace", 2024)
        driver = self.manager.add_driver("Fuel Edit Driver", "FUEL-EDIT-DL")
        trip = self.manager.add_trip(
            truck["id"], driver["id"], "DAV1 to PLAS", 0, 0,
            shipment_date="2026-11-04",
            origin="DAV1",
            destination="PLAS",
        )

        updated = self.manager.update_trip(
            trip["id"],
            {
                "ism_no": None,
                "shipment_date": "2026-11-04",
                "time_in": None,
                "time_out": None,
                "origin": "DAV1",
                "destination": "PLAS",
                "vehicle_id": truck["id"],
                "truck_id": truck["id"],
                "trailer_id": None,
                "driver_id": driver["id"],
                "load_details": "EMPTY",
                "trip_fuel": None,
                "notes": None,
                "route": "DAV1 to PLAS",
                "fuel_allocation": 250,
                "actual_fuel_expense": 1800,
                "fuel_remarks": "Trip fuel",
            },
            edited_by="admin",
            editor_email=None,
        )

        self.assertNotIn("actual_fuel_expense", updated)
        self.assertNotIn("fuel_allocation", updated)
        self.assertNotIn("fuel_remarks", updated)
        self.assertEqual(len(self.client.tables["fuel_logs"]), 1)
        fuel_log = self.client.tables["fuel_logs"][0]
        self.assertEqual(fuel_log["fuel_allocation"], 250.0)
        self.assertEqual(fuel_log["actual_expense"], 1800.0)
        self.assertEqual(fuel_log["remarks"], "Trip fuel")

    def test_trips_reject_missing_or_inactive_truck_and_trailer(self):
        self.configure_davao_plas_routes()
        truck = self.manager.add_vehicle("VALIDATION-TRUCK", "Hino", "300", 2024)
        inactive_trailer = self.manager.add_trailer(
            "VALIDATION-INACTIVE-TRAILER", 36, status="maintenance"
        )
        driver = self.manager.add_driver("Validation Driver", "VALIDATION-DL")
        with self.assertRaisesRegex(FleetManagementError, "trailer is inactive"):
            self.manager.add_trip(
                truck["id"], driver["id"], "DAV1 to PLAS", 0, 0,
                origin="DAV1", destination="PLAS",
                require_truck_rate=True, trailer_id=inactive_trailer["id"],
            )
        with self.assertRaisesRegex(FleetManagementError, "existing active trailer"):
            self.manager.add_trip(
                truck["id"], driver["id"], "DAV1 to PLAS", 0, 0,
                origin="DAV1", destination="PLAS",
                require_truck_rate=True, trailer_id=9999,
            )

        next(
            row for row in self.client.tables["trailers"]
            if row["id"] == inactive_trailer["id"]
        )["status"] = "active"
        next(
            row for row in self.client.tables["vehicles"]
            if row["id"] == truck["id"]
        )["status"] = "maintenance"
        with self.assertRaisesRegex(FleetManagementError, "truck is inactive"):
            self.manager.add_trip(
                truck["id"], driver["id"], "DAV1 to PLAS", 0, 0,
                origin="DAV1", destination="PLAS",
                require_truck_rate=True, trailer_id=inactive_trailer["id"],
            )

    def test_add_vehicle_driver_and_assignment(self):
        vehicle = self.manager.add_vehicle("ABC-123", "Toyota", "Hiace", 2022, "White")
        driver = self.manager.add_driver("Jane Doe", "DL-1001", phone="555-0100")
        assignment = self.manager.assign_vehicle(
            driver["id"], vehicle["id"], "2026-10-03"
        )
        listed = self.manager.list_assignments()

        self.assertEqual(vehicle["plate_number"], "ABC-123")
        self.assertEqual(driver["name"], "Jane Doe")
        self.assertEqual(assignment["driver_id"], driver["id"])
        self.assertEqual(listed[0]["driver_name"], "Jane Doe")
        self.assertEqual(listed[0]["plate_number"], "ABC-123")
        self.assertEqual(self.manager.get_vehicle(vehicle["id"])["status"], "assigned")

    def test_trip_and_maintenance_and_fuel_tracking(self):
        vehicle = self.manager.add_vehicle("XYZ-988", "Mercedes", "Sprinter", 2021, "Blue")
        driver = self.manager.add_driver("John Smith", "DL-9988")

        trip = self.manager.add_trip(
            vehicle["id"], driver["id"], "Accra to Kumasi", 15000, 15375,
            "2026-10-02", "Routine delivery route",
        )
        maintenance = self.manager.add_maintenance(
            vehicle["id"], "service", "Oil change", 120.0
        )
        fuel = self.manager.add_fuel(vehicle["id"], "diesel", 80, 15.5)

        self.assertEqual(trip["route"], "Accra to Kumasi")
        self.assertEqual(maintenance["service_type"], "service")
        self.assertEqual(fuel["total_cost"], 1240.0)
        self.assertEqual(self.manager.dashboard()["recent_trips"], 1)
        self.assertEqual(self.manager.dashboard()["total_fuel_spend"], 1240.0)
        self.assertEqual(self.manager.get_vehicle(vehicle["id"])["odometer"], 15375)

    def test_imported_trip_without_vehicle_or_driver_ids_displays_source_fields(self):
        self.client.tables["trips"] = [{
            "id": 1,
            "vehicle_id": None,
            "driver_id": None,
            "record_date": "2026-09-28",
            "ism_no": "31946326",
            "shipment_date": "2026-09-27",
            "time_in": "10:27:00",
            "time_out": None,
            "origin": "GENSAN",
            "destination": "DAV2",
            "plate_no": "MUB289",
            "load_details": "1P",
            "driver_name": "SALCEDA",
            "trip_fuel": "1ST-105 INV12125 9.27",
            "route": "GENSAN to DAV2",
            "trip_date": "2026-09-27",
        }]

        trip = self.manager.list_trips()[0]
        self.assertEqual(trip["plate_number"], "MUB289")
        self.assertEqual(trip["driver_name"], "SALCEDA")

    def test_trip_and_fuel_enrichment_reads_only_linked_records(self):
        self.client.tables["trips"] = [
            {
                "id": 1,
                "created_by": "dispatcher-1",
                "ism_no": "OWN-TRIP",
                "origin": "DAV1",
                "destination": "PLAS",
                "route_number": 3,
            },
            {
                "id": 2,
                "created_by": "dispatcher-2",
                "ism_no": "OTHER-TRIP",
                "origin": "DAV2",
                "destination": "PLAS",
                "route_number": 6,
            },
        ]
        self.client.tables["fuel_logs"] = [
            {
                "id": 11,
                "trip_id": 1,
                "created_by": "dispatcher-1",
                "fuel_allocation": 350,
                "actual_expense": 200,
                "remarks": "Own fuel",
            },
            {
                "id": 12,
                "trip_id": 2,
                "created_by": "dispatcher-2",
                "fuel_allocation": 500,
                "actual_expense": 450,
            },
        ]

        trip = self.manager.list_trips(user_id="dispatcher-1")[0]
        fuel_queries = [
            query for query in self.client.query_log
            if query["table"] == "fuel_logs" and query["action"] == "select"
        ]
        self.assertEqual(trip["fuel_id"], 11)
        self.assertEqual(trip["fuel_allocation"], 350)
        self.assertEqual(len(fuel_queries), 1)
        self.assertIn(("in", "trip_id", [1]), fuel_queries[0]["filters"])
        self.assertEqual(
            fuel_queries[0]["columns"],
            "id,trip_id,fuel_allocation,actual_expense,remarks,invoice_object_path",
        )

        self.client.query_log.clear()
        fuel = self.manager.list_fuel_logs(user_id="dispatcher-1")[0]
        linked_trip_queries = [
            query for query in self.client.query_log
            if query["table"] == "trips" and query["action"] == "select"
        ]
        self.assertEqual(fuel["trip_ism_no"], "OWN-TRIP")
        self.assertEqual(len(linked_trip_queries), 1)
        self.assertIn(("in", "id", [1]), linked_trip_queries[0]["filters"])
        self.assertIn(("created_by", "dispatcher-1"), linked_trip_queries[0]["filters"])

    def test_trip_date_range_is_filtered_in_the_database_query(self):
        self.client.tables["trips"] = [
            {"id": 1, "shipment_date": "2026-10-01", "ism_no": "IN-RANGE"},
            {"id": 2, "shipment_date": "2026-11-01", "ism_no": "OUT-OF-RANGE"},
        ]

        trips = self.manager.list_trips(
            include_fuel=False,
            start_date="2026-10-01",
            end_date="2026-10-31",
        )

        self.assertEqual([trip["ism_no"] for trip in trips], ["IN-RANGE"])
        trips_query = next(
            query for query in self.client.query_log
            if query["table"] == "trips" and query["action"] == "select"
        )
        self.assertIn(("gte", "shipment_date", "2026-10-01"), trips_query["filters"])
        self.assertIn(("lte", "shipment_date", "2026-10-31"), trips_query["filters"])

    def test_export_report(self):
        self.manager.add_vehicle("ZZZ-001", "Ford", "Transit", 2023)
        self.manager.add_driver("Esther Kofi", "DL-4411")
        with tempfile.TemporaryDirectory() as temp_dir:
            output_path = os.path.join(temp_dir, "report.xlsx")
            result = self.manager.export_report(output_path)
            self.assertTrue(os.path.exists(result["output_path"]))
            self.assertGreater(result["records_written"], 0)
            workbook = load_workbook(output_path, data_only=True)
            self.assertEqual(workbook["Vehicles"]["B5"].value, "ZZZ-001")

    def test_web_export_returns_preformatted_system_wide_excel_workbook(self):
        vehicle = self.manager.add_vehicle("XLS-001", "Toyota", "Hiace", 2024)
        driver = self.manager.add_driver("Excel Driver", "XLS-DL-1")
        self.manager.assign_vehicle(driver["id"], vehicle["id"])
        self.manager.add_maintenance(
            vehicle["id"], "Service", '=HYPERLINK("https://example.com","Open")', 1250.5
        )
        self.manager.add_fuel(vehicle["id"], "Diesel", 50, 60.25)
        self.manager.add_trip(
            vehicle["id"], driver["id"], "Manila to Cavite", 100, 150,
            origin="Manila", destination="Cavite",
        )
        self.client.tables["trips"][0]["trip_count"] = 1
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.sign_in(client)

        response = client.get("/api/export")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.mimetype,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        self.assertIn("fleet_system_report.xlsx", response.headers["Content-Disposition"])
        workbook = load_workbook(BytesIO(response.data), data_only=True)
        assert_excel_report_branding(self, workbook)
        self.assertEqual(
            workbook.sheetnames,
            ["Dashboard", "Vehicles", "Trailers", "Drivers", "Assignments", "Maintenance", "Fuel Logs", "Trips"],
        )
        vehicles = workbook["Vehicles"]
        self.assertEqual(vehicles["B4"].value, "Plate Number")
        self.assertEqual(vehicles["B5"].value, "XLS-001")
        self.assertEqual(vehicles.freeze_panes, "A5")
        self.assertEqual(vehicles.auto_filter.ref, "A4:K5")
        self.assertEqual(workbook["Fuel Logs"]["G5"].value, 3012.5)
        self.assertIn("₱", workbook["Fuel Logs"]["G5"].number_format)
        self.assertEqual(workbook["Maintenance"]["E5"].data_type, "s")
        self.assertEqual(workbook["Trips"]["A4"].value, "Trip Count")
        self.assertEqual(workbook["Trips"]["A5"].value, 1)
        self.assertEqual(workbook["Trips"]["H5"].value, "Manila")

    def test_web_export_handles_fuel_logs_without_total_cost(self):
        vehicle = self.manager.add_vehicle("XLS-FUEL-NULL", "Toyota", "Hiace", 2024)
        fuel_log = self.manager.add_fuel(
            vehicle["id"], "Diesel", quantity=105, price_per_liter=60
        )
        stored_log = next(
            row for row in self.client.tables["fuel_logs"]
            if row["id"] == fuel_log["id"]
        )
        stored_log["total_cost"] = None
        stored_log["actual_expense"] = 9738.75
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.sign_in(client)

        response = client.get("/api/export")

        self.assertEqual(response.status_code, 200)
        workbook = load_workbook(BytesIO(response.data), data_only=True)
        assert_excel_report_branding(self, workbook)
        fuel_logs = workbook["Fuel Logs"]
        self.assertIsNone(fuel_logs["G5"].value)
        actual_expense_column = next(
            cell.column for cell in fuel_logs[4]
            if cell.value == "Actual Expense"
        )
        self.assertEqual(fuel_logs.cell(row=5, column=actual_expense_column).value, 9738.75)
        self.assertEqual(self.manager.dashboard()["total_fuel_spend"], 9738.75)

    def test_web_trip_history_export_returns_trip_details_as_excel(self):
        vehicle = self.manager.add_vehicle("TRIP-XLS-1", "Toyota", "Hiace", 2024)
        driver = self.manager.add_driver("Trip Export Driver", "TRIP-DL-1")
        self.manager.add_trip(
            vehicle["id"],
            driver["id"],
            "Manila to Cavite",
            100,
            150,
            ism_no="ISM-TRIP-1",
            shipment_date="2026-10-05",
            time_in="08:15",
            time_out="10:30",
            origin="Manila",
            destination="Cavite",
            load_details="12 cartons",
            trip_fuel="Diesel",
        )
        self.client.tables["trips"][0]["trip_count"] = 1
        self.client.tables["trips"][0].update({
            "route_number": 3,
            "route_pair": "DAV1 ↔ PLAS",
            "pallet_capacity": 36,
            "truck_route_rate": "1847.00",
            "trip_rate_review_required": False,
        })
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.sign_in(client)

        response = client.get("/api/export/trips")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.mimetype,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        self.assertIn("trip_history.xlsx", response.headers["Content-Disposition"])
        workbook = load_workbook(BytesIO(response.data), data_only=True)
        assert_excel_report_branding(self, workbook)
        self.assertEqual(workbook.sheetnames, ["Trip History"])
        trips = workbook["Trip History"]
        self.assertEqual(trips["A4"].value, "Trip Count")
        self.assertEqual(trips["A5"].value, 1)
        self.assertEqual(trips["C5"].value, "ISM-TRIP-1")
        self.assertEqual(trips["G5"].value, "Manila")
        self.assertEqual(trips["I5"].value, "TRIP-XLS-1")
        self.assertEqual(trips["L5"].value, "Trip Export Driver")
        self.assertEqual(trips["D5"].number_format, "yyyy-mm-dd")
        self.assertEqual(trips["E5"].number_format, "hh:mm")
        self.assertEqual(trips.freeze_panes, "A5")
        self.assertEqual(trips.auto_filter.ref, "A4:Z5")
        self.assertEqual(trips["R5"].value, 1847)
        self.assertIn("₱", trips["R5"].number_format)

    def test_web_fuel_log_export_returns_print_ready_excel(self):
        vehicle = self.manager.add_vehicle("FUEL-XLS-1", "Toyota", "Hiace", 2024)
        driver = self.manager.add_driver("Fuel Export Driver", "FUEL-DL-1")
        trip = self.manager.add_trip(
            vehicle["id"], driver["id"], "Manila to Cavite", 100, 150,
            ism_no="ISM-FUEL-1",
            shipment_date="2026-10-05",
            origin="Manila",
            destination="Cavite",
        )
        self.manager.add_fuel(
            vehicle["id"],
            "Diesel",
            quantity=105,
            price_per_liter=60,
            logged_on="2026-10-05",
            trip_id=trip["id"],
            fuel_allocation=10000,
            actual_expense=6300,
            remarks="Fuel export test",
        )
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.sign_in(client)

        response = client.get("/api/export/fuel")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.mimetype,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        self.assertIn("fuel_logs.xlsx", response.headers["Content-Disposition"])
        workbook = load_workbook(BytesIO(response.data), data_only=True)
        assert_excel_report_branding(self, workbook)
        self.assertEqual(workbook.sheetnames, ["Fuel Logs"])
        fuel_logs = workbook["Fuel Logs"]
        self.assertEqual(fuel_logs["A5"].value.strftime("%Y-%m-%d"), "2026-10-05")
        self.assertEqual(fuel_logs["B5"].value, "ISM-FUEL-1")
        self.assertEqual(fuel_logs["C5"].value, "FUEL-XLS-1")
        self.assertEqual(fuel_logs["E5"].value, 105)
        self.assertEqual(fuel_logs["I5"].value, 6300)
        self.assertIn("₱", fuel_logs["I5"].number_format)
        self.assertEqual(fuel_logs.freeze_panes, "A5")
        self.assertEqual(fuel_logs.page_setup.orientation, "landscape")
        self.assertEqual(fuel_logs.print_area, "'Fuel Logs'!$A$1:$O$5")

    def test_web_trip_history_export_uses_selected_group_and_search(self):
        vehicle = self.manager.add_vehicle("TRIP-XLS-2", "Toyota", "Hiace", 2024)
        first_driver = self.manager.add_driver("Alpha Driver", "TRIP-DL-2")
        second_driver = self.manager.add_driver("Beta Driver", "TRIP-DL-3")
        self.manager.add_trip(
            vehicle["id"],
            first_driver["id"],
            "Manila to Cavite",
            100,
            150,
            ism_no="MATCH-TRIP",
            origin="Manila",
            destination="Cavite",
        )
        self.client.tables["trips"][0]["trip_count"] = 1
        self.manager.add_trip(
            vehicle["id"],
            second_driver["id"],
            "Cavite to Manila",
            150,
            200,
            ism_no="OTHER-TRIP",
            origin="Cavite",
            destination="Manila",
        )
        self.client.tables["trips"][1]["trip_count"] = 2
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.sign_in(client)

        response = client.get(
            "/api/export/trips?group_by=driver_name&search=MATCH-TRIP"
        )

        self.assertEqual(response.status_code, 200)
        workbook = load_workbook(BytesIO(response.data), data_only=True)
        self.assertEqual(workbook.sheetnames, ["Alpha Driver"])
        self.assertEqual(workbook["Alpha Driver"]["A5"].value, 1)
        self.assertEqual(workbook["Alpha Driver"]["C5"].value, "MATCH-TRIP")

    def test_cli_export_report_defaults_to_excel_file(self):
        from fleet_management import _build_cli

        args = _build_cli().parse_args(["export-report"])
        self.assertEqual(args.output, "fleet_system_report.xlsx")

    def test_missing_supabase_configuration_is_reported(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(FleetManagementError, "SUPABASE_URL"):
                FleetManager()

    def test_supabase_rest_endpoint_is_normalized_to_project_url(self):
        self.assertEqual(
            _supabase_project_url("https://project-ref.supabase.co/rest/v1/"),
            "https://project-ref.supabase.co",
        )

    def test_supabase_client_receives_normalized_url(self):
        with patch("fleet_management.create_client") as create_client:
            FleetManager(
                url="https://project-ref.supabase.co/rest/v1/",
                key="test-key",
            )
        create_client.assert_called_once_with(
            "https://project-ref.supabase.co", "test-key"
        )

    def test_dns_error_nested_in_transport_exception_gets_actionable_message(self):
        class BrokenQuery:
            def execute(self):
                try:
                    raise OSError(11001, "getaddrinfo failed")
                except OSError as cause:
                    raise RuntimeError("request transport failed") from cause

        with patch.dict(
            os.environ,
            {"SUPABASE_URL": "https://project-ref.supabase.co"},
        ):
            with self.assertRaisesRegex(
                FleetManagementError, "Could not resolve the Supabase server"
            ):
                self.manager._execute(BrokenQuery())

    def test_missing_trip_migration_has_actionable_error(self):
        class UnmigratedTripsQuery:
            def execute(self):
                raise RuntimeError(
                    "{'message': 'column trips.shipment_date does not exist', "
                    "'code': '42703'}"
                )

        with self.assertRaisesRegex(
            FleetManagementError, "supabase_trips_migration.sql"
        ):
            self.manager._execute(UnmigratedTripsQuery())

    def test_missing_fuel_trip_link_migration_has_actionable_error(self):
        class UnmigratedFuelAllocationQuery:
            def execute(self):
                raise RuntimeError(
                    "{'message': 'column fuel_logs.trip_id does not exist', "
                    "'code': '42703'}"
                )

        with self.assertRaisesRegex(
            FleetManagementError, "supabase_fuel_allocation_migration.sql"
        ):
            self.manager._execute(UnmigratedFuelAllocationQuery())

    def test_missing_route_rate_migration_has_actionable_error(self):
        class UnmigratedRouteRatesQuery:
            def execute(self):
                raise RuntimeError(
                    "{'message': 'column trips.route_id does not exist', "
                    "'code': '42703'}"
                )

        with self.assertRaisesRegex(
            FleetManagementError, "supabase_route_trip_rate_migration.sql"
        ):
            self.manager._execute(UnmigratedRouteRatesQuery())

    def test_outdated_payroll_finalization_function_has_actionable_error(self):
        class OutdatedPayrollFunctionQuery:
            def execute(self):
                raise RuntimeError(
                    "{'message': 'function hashtextext(text) does not exist', "
                    "'code': '42883'}"
                )

        with self.assertRaisesRegex(
            FleetManagementError,
            "updated supabase_payroll_migration.sql",
        ):
            self.manager._execute(OutdatedPayrollFunctionQuery())

    def test_web_dashboard_and_vehicle_form_use_supabase_manager(self):
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.configure_davao_plas_routes()

        self.sign_in(client)
        response = client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"<!doctype html>", response.data.lower())
        self.assertIn(b"/static/app.js", response.data)
        response.close()

        response = client.post(
            "/api/vehicles",
            json={
                "plate_number": "WEB-123",
                "make": "Toyota",
                "model": "Hiace",
                "year": 2022,
            },
            headers={"X-CSRF-Token": self.csrf_token(client)},
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json["data"]["plate_number"], "WEB-123")

        invalid_trailer = client.post(
            "/api/trailers",
            json={
                "plate_number": "WEB-TRAILER-BAD",
                "pallet_capacity": 36.5,
                "status": "active",
            },
            headers={"X-CSRF-Token": self.csrf_token(client)},
        )
        self.assertEqual(invalid_trailer.status_code, 400)
        trailer_response = client.post(
            "/api/trailers",
            json={
                "plate_number": "WEB-TRAILER",
                "pallet_capacity": 36,
                "status": "active",
            },
            headers={"X-CSRF-Token": self.csrf_token(client)},
        )
        self.assertEqual(trailer_response.status_code, 201)
        trailer = trailer_response.json["data"]
        driver = self.manager.add_driver("Web Driver", "WEB-DL-1")
        vehicle = self.manager.list_vehicles()[0]
        response = client.post(
            "/api/trips",
            json={
                "ism_no": "ISM-008",
                "shipment_date": "2026-10-03",
                "time_in": "08:15",
                "time_out": "09:40",
                "origin": "DAV1",
                "destination": "PLAS",
                "truck_id": vehicle["id"],
                "trailer_id": trailer["id"],
                "driver_id": driver["id"],
                "load_details": "12 cartons",
                "trip_fuel": "Diesel",
                "fuel_allocation": 250,
                "actual_fuel_expense": 0,
            },
            headers={"X-CSRF-Token": self.csrf_token(client)},
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json["data"]["ism_no"], "ISM-008")
        self.assertEqual(response.json["data"]["origin"], "DAV1")
        self.assertEqual(response.json["data"]["time_in"], "08:15")
        self.assertEqual(response.json["data"]["trip_fuel"], "Diesel")
        self.assertEqual(response.json["data"]["route_number"], 3)
        self.assertEqual(response.json["data"]["pallet_capacity"], 36)
        self.assertEqual(response.json["data"]["truck_route_rate"], "1847.00")
        self.assertEqual(response.json["data"]["fuel_log"]["fuel_allocation"], 250)
        self.assertEqual(response.json["data"]["fuel_log"]["actual_expense"], 0)
        unconfigured_rate = client.post(
            "/api/trips",
            json={
                "shipment_date": "2026-10-04",
                "origin": "DAV1",
                "destination": "DAV2",
                "truck_id": vehicle["id"],
                "trailer_id": trailer["id"],
                "vehicle_id": vehicle["id"],
                "driver_id": driver["id"],
            },
            headers={"X-CSRF-Token": self.csrf_token(client)},
        )
        self.assertEqual(unconfigured_rate.status_code, 400)
        self.assertIn("Rate not configured", unconfigured_rate.json["error"])

        response = client.get("/api/bootstrap")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["vehicles"][0]["plate_number"], "WEB-123")
        self.assertEqual(response.json["dashboard"]["total_vehicles"], 1)
        self.assertEqual(response.json["dashboard"]["active_drivers"], 1)
        self.assertEqual(response.json["dashboard"]["recent_trips"], 1)
        trip = response.json["trips"][0]
        self.assertEqual(trip["shipment_date"], "2026-10-03")
        self.assertEqual(trip["plate_number"], "WEB-123")
        self.assertEqual(trip["driver_name"], "Web Driver")
        self.assertEqual(trip["truck_route_rate"], "1847.00")
        self.assertEqual(len(response.json["truck_routes"]), 4)
        self.assertEqual(response.json["trips"][0]["trailer_plate_number"], "WEB-TRAILER")

    def test_admin_can_edit_existing_trailer_and_dispatcher_cannot(self):
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.sign_in(client)
        csrf = self.csrf_token(client)

        created = client.post(
            "/api/trailers",
            json={
                "plate_number": "EDIT-TRAILER-1",
                "year_model": 2007,
                "make_model": "0",
                "mv_file_no": "1244-00000043278",
                "engine_no": "NA",
                "chassis_no": "LTOX111010-048C",
                "status": "active",
            },
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(created.status_code, 201)
        trailer_id = created.json["data"]["id"]
        self.assertIsNone(created.json["data"]["pallet_capacity"])
        self.assertTrue(created.json["data"]["capacity_review_required"])

        updated = client.patch(
            f"/api/trailers/{trailer_id}",
            json={
                "plate_number": "EDIT-TRAILER-UPDATED",
                "year_model": 2008,
                "make_model": "Updated model",
                "mv_file_no": "MV-UPDATED-001",
                "engine_no": "ENGINE-UPDATED",
                "chassis_no": "CHASSIS-UPDATED",
                "pallet_capacity": 46,
                "trailer_type": "Flatbed",
                "status": "active",
                "remarks": "Capacity verified",
            },
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json["data"]["plate_number"], "EDIT-TRAILER-UPDATED")
        self.assertEqual(updated.json["data"]["year_model"], 2008)
        self.assertEqual(updated.json["data"]["pallet_capacity"], 46)
        self.assertFalse(updated.json["data"]["capacity_review_required"])
        self.assertEqual(updated.json["data"]["remarks"], "Capacity verified")
        persisted = self.manager.list_trailers()[0]
        self.assertEqual(persisted["mv_file_no"], "MV-UPDATED-001")
        self.assertEqual(persisted["engine_no"], "ENGINE-UPDATED")
        self.assertEqual(persisted["chassis_no"], "CHASSIS-UPDATED")

        dispatcher_auth = FakeAuthClient()
        dispatcher_auth.user.user_metadata = {"role": "dispatcher"}
        dispatcher_client = web_app.app.test_client()
        self.sign_in(dispatcher_client, dispatcher_auth)
        dispatcher_response = dispatcher_client.patch(
            f"/api/trailers/{trailer_id}",
            json={
                "plate_number": "UNAUTHORIZED-EDIT",
                "pallet_capacity": 36,
                "status": "active",
            },
            headers={"X-CSRF-Token": self.csrf_token(dispatcher_client)},
        )
        self.assertEqual(dispatcher_response.status_code, 403)
        self.assertEqual(
            self.manager.list_trailers()[0]["plate_number"],
            "EDIT-TRAILER-UPDATED",
        )

    def test_dispatcher_is_limited_to_owned_records_and_allowed_endpoints(self):
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        vehicle = self.manager.add_vehicle("DSP-123", "Toyota", "Hiace", 2022)
        driver = self.manager.add_driver("Dispatcher Driver", "DSP-DL-1")
        own_trip = self.manager.add_trip(
            vehicle["id"], driver["id"], "Origin to Destination", 0, 0,
            ism_no="DSP-OWN", origin="Origin", destination="Destination",
            created_by="auth-user-1",
        )
        self.manager.add_trip(
            vehicle["id"], driver["id"], "Other to Route", 0, 0,
            ism_no="OTHER-TRIP", origin="Other", destination="Route",
            created_by="another-dispatcher",
        )
        auth_client = FakeAuthClient()
        auth_client.user.user_metadata = {"role": "dispatcher", "full_name": "Dispatch User"}
        auth_client.user.app_metadata = {"role": "administrator"}
        client = web_app.app.test_client()
        self.sign_in(client, auth_client)

        bootstrap = client.get("/api/bootstrap")
        self.assertEqual(bootstrap.status_code, 200)
        self.assertEqual(bootstrap.json["user"]["role"], "dispatcher")
        self.assertEqual([row["id"] for row in bootstrap.json["trips"]], [own_trip["id"]])
        self.assertEqual(bootstrap.json["dashboard"]["total_trips"], 1)
        self.assertNotIn("total_vehicles", bootstrap.json["dashboard"])
        self.assertEqual(
            bootstrap.json["drivers"],
            [{"id": driver["id"], "name": "Dispatcher Driver", "status": "active"}],
        )

        csrf = bootstrap.json["csrf_token"]
        denied_vehicle_create = client.post(
            "/api/vehicles",
            json={"plate_number": "DENIED", "make": "Toyota", "model": "Hiace", "year": 2022},
            headers={"X-CSRF-Token": csrf},
        )
        denied_vehicle_list = client.get("/api/vehicles")
        denied_capacity_update = client.patch(
            f"/api/vehicles/{vehicle['id']}/capacity",
            json={"pallet_capacity": 46},
            headers={"X-CSRF-Token": csrf},
        )
        denied_driver_list = client.get("/api/drivers")
        denied_payroll = client.get("/api/payroll?start_date=2026-10-01&end_date=2026-10-31")
        denied_export = client.get("/api/export")
        denied_delete = client.delete(
            f"/api/trips/{own_trip['id']}",
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(denied_vehicle_create.status_code, 403)
        self.assertEqual(denied_vehicle_list.status_code, 403)
        self.assertEqual(denied_capacity_update.status_code, 403)
        self.assertEqual(denied_driver_list.status_code, 403)
        self.assertEqual(denied_payroll.status_code, 403)
        self.assertEqual(denied_export.status_code, 403)
        self.assertEqual(denied_delete.status_code, 403)

        created_trip = client.post(
            "/api/trips",
            json={
                "ism_no": "DSP-NEW",
                "shipment_date": "2026-10-03",
                "origin": "Origin",
                "destination": "Destination",
                "vehicle_id": vehicle["id"],
                "driver_id": driver["id"],
                "created_by": "another-dispatcher",
            },
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(created_trip.status_code, 403)
        self.assertIn("Departure", created_trip.json["error"])
        self.assertEqual(len(self.manager.list_trips(user_id="auth-user-1")), 1)

    def test_dispatcher_cannot_upload_legacy_trip_manifest(self):
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        vehicle = self.manager.add_vehicle("DOC-123", "Toyota", "Hiace", 2022)
        driver = self.manager.add_driver("Document Driver", "DOC-DL-1")
        trip = self.manager.add_trip(
            vehicle["id"], driver["id"], "Origin to Destination", 0, 0,
            ism_no="DOC-TRIP", origin="Origin", destination="Destination",
            created_by="auth-user-1",
        )

        auth_client = FakeAuthClient()
        auth_client.user.user_metadata = {"role": "dispatcher"}
        client = web_app.app.test_client()
        self.sign_in(client, auth_client)
        csrf = self.csrf_token(client)

        response = client.post(
            f"/api/trips/{trip['id']}/manifest",
            data={"image": (BytesIO(b"legacy manifest"), "manifest.png")},
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(response.status_code, 403)
        self.assertIn("Departure", response.json["error"])
        self.assertFalse(self.client.tables.get("notifications"))

    def test_dispatcher_cannot_edit_legacy_trip_but_can_view_its_history(self):
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        self.configure_davao_plas_routes()
        vehicle = self.manager.add_vehicle("EDIT-123", "Toyota", "Hiace", 2022)
        trailer = self.manager.add_trailer("EDIT-TRAILER", 36)
        driver = self.manager.add_driver("Edit Driver", "EDIT-DL-1")
        own_trip = self.manager.add_trip(
            vehicle["id"],
            driver["id"],
            "DAV1 to PLAS",
            0,
            0,
            ism_no="EDIT-TRIP",
            shipment_date="2026-10-01",
            origin="DAV1",
            destination="PLAS",
            trailer_id=trailer["id"],
            require_truck_rate=True,
            created_by="auth-user-1",
        )
        other_trip = self.manager.add_trip(
            vehicle["id"],
            driver["id"],
            "Other Origin to Other Destination",
            0,
            0,
            ism_no="OTHER-EDIT-TRIP",
            created_by="another-dispatcher",
        )
        auth_client = FakeAuthClient()
        auth_client.user.user_metadata = {"role": "dispatcher"}
        client = web_app.app.test_client()
        self.sign_in(client, auth_client)
        csrf = self.csrf_token(client)

        response = client.patch(
            f"/api/trips/{own_trip['id']}",
            json={
                "ism_no": "EDIT-TRIP-UPDATED",
                "shipment_date": "2026-10-02",
                "time_in": "08:00",
                "time_out": "10:00",
                "origin": "GENSAN",
                "destination": "DAV2",
                "truck_id": vehicle["id"],
                "trailer_id": trailer["id"],
                "vehicle_id": vehicle["id"],
                "driver_id": driver["id"],
                "load_details": "Updated load",
                "trip_fuel": "Diesel",
            },
            headers={"X-CSRF-Token": csrf},
        )
        denied = client.patch(
            f"/api/trips/{other_trip['id']}",
            json={
                "ism_no": "NO-ACCESS",
                "shipment_date": "2026-10-02",
                "origin": "No",
                "destination": "Access",
                "vehicle_id": vehicle["id"],
                "driver_id": driver["id"],
            },
            headers={"X-CSRF-Token": csrf},
        )

        self.assertEqual(response.status_code, 403)
        self.assertIn("Departure", response.json["error"])
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(
            self.manager.get_trip(own_trip["id"])["destination"],
            "PLAS",
        )
        self.manager.client.tables["trip_edit_history"] = [{
            "id": 1,
            "trip_id": own_trip["id"],
            "edited_by": "auth-user-1",
            "edited_by_email": "dispatcher@example.com",
            "edited_at": "2026-10-02T08:00:00+00:00",
            "old_values": {"destination": "Old Destination"},
            "new_values": {"destination": "New Destination"},
        }]
        history = client.get(f"/api/trips/{own_trip['id']}/history")
        denied_history = client.get(f"/api/trips/{other_trip['id']}/history")
        self.assertEqual(history.status_code, 200)
        self.assertEqual(history.json["history"][0]["edited_by_email"], "dispatcher@example.com")
        self.assertEqual(denied_history.status_code, 403)

    def test_dispatcher_creates_notification_for_each_supported_record_type(self):
        vehicle = self.manager.add_vehicle("NOTIFY-1", "Toyota", "Hiace", 2024)
        trailer = self.manager.add_trailer("NOTIFY-TRAILER", 46)
        self.configure_route(
            7, "GENSAN", "DAV2", "GENSAN ↔ DAV2",
            {36: "11000.00", 46: "14000.00"},
        )
        driver = self.manager.add_driver("Notify Driver", "NOTIFY-DL-1")
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        auth_client = FakeAuthClient()
        auth_client.user.user_metadata = {
            "role": "dispatcher",
            "full_name": "Juan Dela Cruz",
        }
        auth_client.user.app_metadata = {"role": "administrator"}
        client = web_app.app.test_client()
        self.sign_in(client, auth_client)
        csrf = self.csrf_token(client)

        trip_response = client.post(
            "/api/trips",
            json={
                "ism_no": "31946326",
                "shipment_date": "2026-10-08",
                "origin": "GENSAN",
                "destination": "DAV2",
                "truck_id": vehicle["id"],
                "trailer_id": trailer["id"],
                "vehicle_id": vehicle["id"],
                "driver_id": driver["id"],
            },
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(trip_response.status_code, 403)

        requests = [
            (
                "fuel",
                {
                    "vehicle_id": vehicle["id"],
                    "fuel_type": "Diesel",
                    "quantity": 50,
                    "price_per_liter": 70,
                    "total_cost": 3500,
                },
                "NEW_FUEL_LOG",
            ),
            (
                "maintenance",
                {
                    "vehicle_id": vehicle["id"],
                    "service_type": "Oil change",
                    "description": "Scheduled service",
                    "cost": 1200,
                },
                "NEW_MAINTENANCE_LOG",
            ),
        ]
        with patch.object(web_app, "_admin_recipient_ids", return_value=["admin-user"]):
            created_records = []
            for resource, payload, expected_type in requests:
                response = client.post(
                    f"/api/{resource}",
                    json=payload,
                    headers={"X-CSRF-Token": csrf},
                )
                self.assertEqual(response.status_code, 201)
                created_records.append((response.json["data"], expected_type))

        notifications = self.client.tables["notifications"]
        self.assertEqual(len(notifications), 2)
        for record, expected_type in created_records:
            matching = [
                item for item in notifications
                if item["record_id"] == str(record["id"])
                and item["notification_type"] == expected_type
            ]
            self.assertEqual(len(matching), 1)
            self.assertEqual(matching[0]["notification_type"], expected_type)
            self.assertEqual(matching[0]["recipient_user_id"], "admin-user")
            self.assertEqual(matching[0]["actor_user_id"], "auth-user-1")
            self.assertEqual(matching[0]["actor_name"], "Juan Dela Cruz")
            self.assertFalse(matching[0]["is_read"])
        self.assertNotIn(
            "31946326",
            [item.get("ism_no") for item in self.client.tables["trips"]],
        )

    def test_dispatcher_notification_creation_is_idempotent_per_record(self):
        web_app.manager = self.manager
        with patch.object(web_app, "_admin_recipient_ids", return_value=["admin-user"]):
            record = {
                "id": 51,
                "origin": "GENSAN",
                "destination": "DAV2",
                "ism_no": "ISM-51",
            }
            actor = {
                "id": "dispatcher-id",
                "full_name": "Dispatcher",
                "email": "dispatcher@example.com",
            }
            web_app._create_dispatcher_notifications("trips", record, actor)
            web_app._create_dispatcher_notifications("trips", record, actor)

        self.assertEqual(len(self.client.tables["notifications"]), 1)

    def test_admin_notification_api_scopes_records_and_marks_them_read(self):
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        self.client.tables["notifications"] = [
            {
                "id": 1,
                "recipient_user_id": "admin-user",
                "actor_user_id": "dispatcher-id",
                "actor_name": "Maria Santos",
                "actor_email": "maria@example.com",
                "notification_type": "NEW_FUEL_LOG",
                "module": "fuel",
                "record_id": "10",
                "title": "New Fuel Log Added",
                "message": "Vehicle: MUB289",
                "is_read": False,
                "created_at": "2026-10-08T01:10:00+00:00",
                "read_at": None,
            },
            {
                "id": 2,
                "recipient_user_id": "another-admin",
                "actor_user_id": "dispatcher-id",
                "actor_name": "Another Dispatcher",
                "actor_email": "other@example.com",
                "notification_type": "NEW_TRIP",
                "module": "trips",
                "record_id": "11",
                "title": "New Trip Added",
                "message": "GENSAN → DAV2",
                "is_read": False,
                "created_at": "2026-10-08T01:11:00+00:00",
                "read_at": None,
            },
        ]
        auth_client = FakeAuthClient()
        auth_client.user.id = "admin-user"
        client = web_app.app.test_client()
        self.sign_in(client, auth_client)

        listing = client.get(
            "/api/notifications?dispatcher=maria&type=new_fuel_log&date=2026-10-08&status=unread"
        )
        self.assertEqual(listing.status_code, 200)
        self.assertEqual([row["id"] for row in listing.json["notifications"]], [1])
        self.assertEqual(client.get("/api/notifications/unread-count").json["unread_count"], 1)

        read = client.patch(
            "/api/notifications/1/read",
            headers={"X-CSRF-Token": self.csrf_token(client)},
        )
        self.assertEqual(read.status_code, 200)
        self.assertTrue(read.json["notification"]["is_read"])
        self.assertTrue(read.json["notification"]["read_at"])
        self.assertEqual(client.get("/api/notifications/unread-count").json["unread_count"], 0)
        self.assertEqual(
            self.client.tables["notifications"][0]["message"],
            "Vehicle: MUB289",
        )
        self.client.tables["notifications"].append({
            "id": 3,
            "recipient_user_id": "admin-user",
            "actor_user_id": "dispatcher-id",
            "actor_name": "Maria Santos",
            "actor_email": "maria@example.com",
            "notification_type": "NEW_TRIP",
            "module": "trips",
            "record_id": "12",
            "title": "New Trip Added",
            "message": "GENSAN → DAV2",
            "is_read": False,
            "created_at": "2026-10-08T01:12:00+00:00",
            "read_at": None,
        })
        read_all = client.patch(
            "/api/notifications/read-all",
            headers={"X-CSRF-Token": self.csrf_token(client)},
        )
        self.assertEqual(read_all.status_code, 200)
        self.assertEqual(read_all.json["updated"], 1)
        self.assertTrue(self.client.tables["notifications"][2]["is_read"])
        self.assertFalse(self.client.tables["notifications"][1]["is_read"])

    def test_dispatcher_cannot_access_admin_notifications(self):
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        auth_client = FakeAuthClient()
        auth_client.user.user_metadata = {"role": "dispatcher"}
        auth_client.user.app_metadata = {"role": "administrator"}
        client = web_app.app.test_client()
        self.sign_in(client, auth_client)

        self.assertEqual(client.get("/api/notifications").status_code, 403)
        self.assertEqual(client.get("/api/notifications/unread-count").status_code, 403)

    def test_notification_failure_does_not_fail_successful_dispatcher_fuel_record(self):
        vehicle = self.manager.add_vehicle("NOTIFY-FAIL", "Toyota", "Hiace", 2024)
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        auth_client = FakeAuthClient()
        auth_client.user.user_metadata = {"role": "dispatcher"}
        client = web_app.app.test_client()
        self.sign_in(client, auth_client)
        csrf = self.csrf_token(client)

        payload = {
            "vehicle_id": vehicle["id"],
            "fuel_type": "Diesel",
            "quantity": 50,
            "price_per_liter": 70,
            "total_cost": 3500,
        }
        with patch.object(
            self.manager,
            "add_fuel",
            side_effect=FleetManagementError("Fuel log insert failed"),
        ):
            failed_insert = client.post(
                "/api/fuel",
                json=payload,
                headers={"X-CSRF-Token": csrf},
            )
        self.assertEqual(failed_insert.status_code, 503)
        self.assertFalse(self.client.tables.get("notifications"))

        with patch.object(
            web_app, "_admin_recipient_ids", side_effect=RuntimeError("Auth lookup failed")
        ):
            with self.assertLogs(web_app.logger, level="ERROR"):
                response = client.post(
                    "/api/fuel",
                    json=payload,
                    headers={"X-CSRF-Token": csrf},
                )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(len(self.client.tables["fuel_logs"]), 1)
        self.assertFalse(self.client.tables.get("notifications"))

    def test_web_reports_missing_supabase_configuration(self):
        web_app.manager = None
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.sign_in(client)
        with patch.dict(os.environ, {}, clear=True):
            response = client.get("/api/bootstrap")
        self.assertEqual(response.status_code, 503)
        self.assertIn(b"SUPABASE_URL", response.data)

    def csrf_token(self, client):
        response = client.get("/api/bootstrap")
        self.assertEqual(response.status_code, 200)
        return response.json["csrf_token"]

    def sign_in(self, client, auth_client=None):
        patcher = patch.object(
            web_app,
            "get_auth_client",
            return_value=auth_client or FakeAuthClient(),
        )
        patcher.start()
        self.addCleanup(patcher.stop)
        csrf = client.get("/api/auth/csrf").json["csrf_token"]
        response = client.post(
            "/api/auth/login",
            json={"email": "fleet@example.com", "password": "correct-password"},
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("HttpOnly", response.headers.get("Set-Cookie", ""))
        cookies = response.headers.getlist("Set-Cookie")
        for name in ("glfs_access_token", "glfs_refresh_token"):
            auth_cookie = next(cookie for cookie in cookies if cookie.startswith(f"{name}="))
            self.assertNotIn("Max-Age=", auth_cookie)
            self.assertNotIn("Expires=", auth_cookie)
        with client.session_transaction() as browser_session:
            self.assertFalse(browser_session.permanent)
            self.assertIn("last_activity", browser_session)
        return response

    def test_app_and_api_require_authentication_but_login_assets_are_public(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()

        self.assertEqual(client.get("/").status_code, 302)
        self.assertEqual(client.get("/api/bootstrap").status_code, 401)
        self.assertEqual(client.get("/static/index.html").status_code, 302)
        login_page = client.get("/login")
        self.assertEqual(login_page.status_code, 200)
        self.assertIn(b'id="login-loading-screen"', login_page.data)
        self.assertIn(b"Logging in, please wait", login_page.data)
        login_page.close()
        login_script = client.get("/static/login.js")
        self.assertEqual(login_script.status_code, 200)
        self.assertIn(b'loadingScreen.hidden = false', login_script.data)
        self.assertIn(b'loadingScreen.hidden = true', login_script.data)
        login_script.close()
        self.sign_in(client)
        index_page = client.get("/static/index.html")
        self.assertEqual(index_page.status_code, 200)
        self.assertIn(b'id="app-loading-screen"', index_page.data)
        self.assertIn(b"tailwind.generated.css?v=driver-route-summary-4", index_page.data)
        self.assertIn(b"app.js?v=trip-record-admin-edit-4", index_page.data)
        index_page.close()

    def test_login_rejects_bad_credentials_and_requires_csrf(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        with patch.object(web_app, "get_auth_client", return_value=FakeAuthClient()):
            csrf = client.get("/api/auth/csrf").json["csrf_token"]
            no_csrf = client.post(
                "/api/auth/login",
                json={"email": "fleet@example.com", "password": "correct-password"},
            )
            bad_password = client.post(
                "/api/auth/login",
                json={"email": "fleet@example.com", "password": "wrong-password"},
                headers={"X-CSRF-Token": csrf},
            )
        self.assertEqual(no_csrf.status_code, 403)
        self.assertEqual(bad_password.status_code, 401)
        self.assertIn(b"Sign-in failed", bad_password.data)

    def test_login_reports_missing_supabase_anon_key(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        with patch.object(web_app, "_supabase_setting", return_value=None):
            csrf = client.get("/api/auth/csrf").json["csrf_token"]
            response = client.post(
                "/api/auth/login",
                json={"email": "fleet@example.com", "password": "correct-password"},
                headers={"X-CSRF-Token": csrf},
            )
        self.assertEqual(response.status_code, 503)
        self.assertIn(b"SUPABASE_ANON_KEY", response.data)

    def test_mutations_require_csrf_and_logout_clears_authenticated_session(self):
        web_app.manager = self.manager
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        auth_client = FakeAuthClient()
        self.sign_in(client, auth_client)
        csrf = self.csrf_token(client)
        payload = {
            "plate_number": "CSRF-1",
            "make": "Toyota",
            "model": "Hiace",
            "year": 2022,
        }
        blocked = client.post("/api/vehicles", json=payload)
        created = client.post(
            "/api/vehicles",
            json=payload,
            headers={"X-CSRF-Token": csrf},
        )
        logout = client.post(
            "/api/auth/logout",
            headers={"X-CSRF-Token": csrf},
        )
        protected = client.get("/api/bootstrap")
        self.assertEqual(blocked.status_code, 403)
        self.assertEqual(created.status_code, 201)
        self.assertEqual(logout.status_code, 200)
        self.assertEqual(protected.status_code, 401)

    def test_logout_clears_local_session_without_csrf_token(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.sign_in(client)

        response = client.post(
            "/api/auth/logout",
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("/login", response.json["redirect"])
        self.assertTrue(any(
            "glfs_access_token=;" in cookie
            for cookie in response.headers.getlist("Set-Cookie")
        ))
        self.assertEqual(client.get("/api/bootstrap").status_code, 401)

    def test_expired_access_token_is_refreshed(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        auth_client = FakeAuthClient()
        self.sign_in(client, auth_client)
        auth_client.auth_session.access_token = "refreshed-access-token"
        # The old browser token expires; the refresh token supplies a new one.
        response = client.get("/api/auth/me")
        self.assertEqual(response.status_code, 200)
        self.assertIn("refreshed-access-token", response.headers.get("Set-Cookie", ""))

    def test_idle_session_expires_after_three_minutes_and_clears_auth_cookies(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.sign_in(client)
        with client.session_transaction() as browser_session:
            browser_session["last_activity"] = (
                time.time() - web_app.SESSION_IDLE_TIMEOUT_SECONDS - 1
            )

        response = client.get("/api/bootstrap")

        self.assertEqual(response.status_code, 401)
        self.assertIn(b"inactivity", response.data)
        self.assertTrue(any(
            "glfs_refresh_token=;" in cookie
            for cookie in response.headers.getlist("Set-Cookie")
        ))

    def test_idle_browser_redirect_shows_inactivity_notice(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.sign_in(client)
        with client.session_transaction() as browser_session:
            browser_session["last_activity"] = (
                time.time() - web_app.SESSION_IDLE_TIMEOUT_SECONDS - 1
            )

        response = client.get("/")

        self.assertEqual(response.status_code, 302)
        self.assertIn("/login?expired=1", response.headers["Location"])
        login_page = client.get(response.headers["Location"])
        self.assertIn(b"You have been logged out due to inactivity.", login_page.data)
        login_page.close()

    def test_expired_browser_redirect_forces_login_page(self):
        web_app.app.config["TESTING"] = True
        client = web_app.app.test_client()
        self.sign_in(client)

        response = client.get("/login?expired=1")

        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Welcome back", response.data)
        self.assertTrue(any(
            "glfs_access_token=;" in cookie
            for cookie in response.headers.getlist("Set-Cookie")
        ))
        response.close()


class SystemSettingsApiTests(unittest.TestCase):
    def test_settings_api_is_admin_only(self):
        manager = SimpleNamespace(
            list_driver_pay_rates=Mock(return_value=[]),
            list_truck_routes=Mock(return_value=[]),
            list_truck_route_rates=Mock(return_value=[]),
        )
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "get_manager", return_value=manager):
            client = web_app.app.test_client()
            response = client.get("/api/settings")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["driver_pay_rates"], [])
        self.assertEqual(response.json["truck_routes"], [])
        self.assertEqual(response.json["truck_route_rates"], [])

        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "_is_dispatcher", return_value=True):
            denied = web_app.app.test_client().get("/api/settings")

        self.assertEqual(denied.status_code, 403)

    def test_settings_api_saves_driver_allowances_and_rejects_bad_amounts(self):
        manager = SimpleNamespace(
            update_driver_pay_rates=Mock(return_value=[
                {"route_class": "short", "allowance": "250.00"},
                {"route_class": "long", "allowance": "1000.00"},
            ])
        )
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "get_manager", return_value=manager):
            client = web_app.app.test_client()
            with client.session_transaction() as browser_session:
                browser_session["csrf_token"] = "settings-test-csrf"
            response = client.put(
                "/api/settings/driver-pay-rates",
                json={"short": "250", "long": "1000.00"},
                headers={"X-CSRF-Token": "settings-test-csrf"},
            )
            invalid = client.put(
                "/api/settings/driver-pay-rates",
                json={"short": "-1", "long": "1000.00"},
                headers={"X-CSRF-Token": "settings-test-csrf"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            manager.update_driver_pay_rates.call_args.args[0],
            {"short": "250.00", "long": "1000.00"},
        )
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(manager.update_driver_pay_rates.call_count, 1)

    def test_settings_api_saves_route_defaults_and_hauling_rates(self):
        manager = SimpleNamespace(
            update_truck_route_rate=Mock(return_value={
                "id": 17,
                "hauling_rate": "12500.00",
                "active": True,
            }),
            update_truck_route=Mock(return_value={
                "id": 8,
                "fuel_allocation": "42.50",
                "active": True,
            }),
        )
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "get_manager", return_value=manager):
            client = web_app.app.test_client()
            with client.session_transaction() as browser_session:
                browser_session["csrf_token"] = "settings-test-csrf"
            headers = {"X-CSRF-Token": "settings-test-csrf"}
            rate_response = client.put(
                "/api/settings/truck-rates/17",
                json={"hauling_rate": "12500", "active": True},
                headers=headers,
            )
            route_response = client.put(
                "/api/settings/routes/8",
                json={"fuel_allocation": "42.50", "active": True},
                headers=headers,
            )
            invalid_response = client.put(
                "/api/settings/routes/8",
                json={"fuel_allocation": "-1", "active": True},
                headers=headers,
            )

        self.assertEqual(rate_response.status_code, 200)
        manager.update_truck_route_rate.assert_called_once_with(
            17, "12500.00", True
        )
        self.assertEqual(route_response.status_code, 200)
        manager.update_truck_route.assert_called_once_with(
            8, "42.50", True
        )
        self.assertEqual(invalid_response.status_code, 400)
        self.assertEqual(manager.update_truck_route.call_count, 1)

    def test_dispatcher_cannot_update_settings_through_direct_api(self):
        manager = SimpleNamespace(update_truck_route=Mock())
        with patch.dict(
            web_app.app.config,
            {"TESTING": True, "TEST_AUTH_BYPASS": True},
        ), patch.object(web_app, "_is_dispatcher", return_value=True), patch.object(
            web_app, "get_manager", return_value=manager
        ):
            response = web_app.app.test_client().put(
                "/api/settings/routes/8",
                json={"fuel_allocation": "42.50", "active": True},
            )

        self.assertEqual(response.status_code, 403)
        manager.update_truck_route.assert_not_called()


class DriverPaySettingsPersistenceTests(unittest.TestCase):
    def test_driver_allowances_are_saved_atomically_by_server_rpc(self):
        data = [
            {"route_class": "short", "allowance": "250.00"},
            {"route_class": "long", "allowance": "1000.00"},
        ]
        execute = Mock(return_value=SimpleNamespace(data=data))
        rpc = Mock(return_value=SimpleNamespace(execute=execute))
        manager = FleetManager(client=SimpleNamespace(rpc=rpc))

        updated = manager.update_driver_pay_rates({
            "short": "250.00",
            "long": "1000.00",
        })

        self.assertEqual(updated, data)
        rpc.assert_called_once_with(
            "update_driver_pay_rates",
            {
                "p_short_allowance": "250.00",
                "p_long_allowance": "1000.00",
            },
        )


class SettingsNavigationTests(unittest.TestCase):
    def test_settings_navigation_and_legacy_routes_are_admin_guarded(self):
        project_root = os.path.dirname(os.path.dirname(__file__))
        with open(
            os.path.join(project_root, "static", "index.html"),
            encoding="utf-8",
        ) as index_file:
            index_html = index_file.read()
        with open(
            os.path.join(project_root, "static", "app.js"),
            encoding="utf-8",
        ) as app_js_file:
            app_js = app_js_file.read()

        self.assertIn(
            'href="#settings" data-page="settings" data-role="administrator"',
            index_html,
        )
        self.assertIn('if (state.page === "settings" && !isAdministrator)', app_js)
        self.assertIn('["truck-rates", "Truck route rates"]', app_js)
        self.assertIn('<th>Route No.</th><th>Origin</th><th>Destination</th>', app_js)
        self.assertIn('function renderTruckRouteRates()', app_js)
        self.assertIn('vehicles: "fleet"', app_js)
        self.assertIn('drivers: "drivers"', app_js)
        self.assertIn('assignments: "assignments"', app_js)
        self.assertIn('if (legacySettingsSections[requestedPage])', app_js)
        self.assertIn('state.page === "settings" && state.settings.section === "dispatch"', app_js)
        self.assertIn('data-action="dispatch-reload">Retry dispatch configuration', app_js)


if __name__ == "__main__":
    unittest.main()
