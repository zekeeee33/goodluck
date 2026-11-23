import re
import unittest
from io import BytesIO

from openpyxl import load_workbook

from excel_report import build_filtered_trip_excel_report, build_trip_excel_report
from report_branding import REPORT_ADDRESS
from trip_pdf_report import _short_route_location, build_trip_pdf_report
from trip_report_utils import (
    completed_trip_records,
    group_trip_records,
    group_trip_records_by_route,
    order_trip_records,
)


def trip(trip_count, *, driver="Driver A", origin="Origin", destination="Destination"):
    return {
        "id": trip_count + 100,
        "trip_count": trip_count,
        "status": "completed",
        "trip_date": "2026-01-01",
        "shipment_date": "2026-01-01",
        "driver_name": driver,
        "truck_plate": "TRUCK-1",
        "truck_plate_number": "TRUCK-1",
        "trailer_plate": "TRAILER-1",
        "trailer_plate_number": "TRAILER-1",
        "origin": origin,
        "destination": destination,
        "route": f"{origin} to {destination}",
        "route_number": 1,
        "route_pair": f"{origin}-{destination}",
        "trip_revenue": 100,
    }


class TripCountReportTests(unittest.TestCase):
    def setUp(self):
        self.trips = [
            trip(3, driver="Driver A"),
            trip(1, driver="Driver B"),
            trip(2, driver="Driver A"),
        ]

    def test_trip_records_and_groups_follow_trip_count(self):
        self.assertEqual(
            [item["trip_count"] for item in order_trip_records(self.trips)],
            [1, 2, 3],
        )
        self.assertEqual(
            [item["trip_count"] for item in completed_trip_records(self.trips)],
            [1, 2, 3],
        )
        driver_groups = dict(group_trip_records(self.trips, "driver"))
        self.assertEqual(
            [item["trip_count"] for item in driver_groups["Driver A"]],
            [2, 3],
        )
        route_groups = group_trip_records_by_route(self.trips)
        self.assertEqual(
            [item["trip_count"] for item in route_groups[0]["trips"]],
            [1, 2, 3],
        )

    def test_trip_history_excel_uses_numeric_count_and_chronological_rows(self):
        workbook = load_workbook(build_trip_excel_report(self.trips))
        worksheet = workbook["Trip History"]
        self.assertEqual(worksheet["B1"].value, "Fleet Management System - Trip History")
        self.assertEqual(worksheet["B2"].value, REPORT_ADDRESS)
        self.assertEqual(len(worksheet._images), 1)
        self.assertEqual(worksheet._images[0].anchor._from.col, 0)
        self.assertEqual(worksheet._images[0].anchor._from.row, 0)
        self.assertEqual(worksheet._images[0].anchor.ext.cx, 96 * 9525)
        self.assertEqual(worksheet["A4"].value, "Trip Count")
        self.assertEqual(
            [worksheet.cell(row=row, column=1).value for row in range(5, 8)],
            [1, 2, 3],
        )
        self.assertTrue(all(
            isinstance(worksheet.cell(row=row, column=1).value, int)
            for row in range(5, 8)
        ))

    def test_filtered_excel_details_include_trip_count(self):
        trips = [
            {**self.trips[0], "route_number": 2, "origin": "DAV1", "destination": "DAV2"},
            {**self.trips[1], "route_number": 1, "origin": "DAV1", "destination": "GENSAN"},
            {**self.trips[2], "route_number": 2, "origin": "DAV1", "destination": "DAV2"},
        ]
        workbook = load_workbook(build_filtered_trip_excel_report(
            trips,
            {"title": "All Trips", "generated_at": "", "filter_summary": "All trips"},
        ))
        self.assertTrue(all(
            worksheet["B2"].value == REPORT_ADDRESS
            and len(worksheet._images) == 1
            for worksheet in workbook.worksheets
        ))
        worksheet = workbook["Route Details"]
        self.assertEqual(worksheet["B1"].value, "Detailed Route Records")
        self.assertEqual(worksheet["A5"].value, "Route")
        self.assertEqual(worksheet["B5"].value, "Origin")
        self.assertEqual(worksheet["C5"].value, "Destination")
        self.assertEqual(worksheet["D5"].value, "Trip Count")
        self.assertEqual(len(worksheet.tables), 1)
        self.assertEqual(
            [worksheet.cell(row=row, column=1).value for row in range(6, 9)],
            ["Route 1", "Route 2", "Route 2"],
        )
        self.assertEqual(
            [worksheet.cell(row=row, column=4).value for row in range(6, 9)],
            [1, 2, 3],
        )
        self.assertNotIn(
            "Total Revenue",
            [
                workbook["Overall Summary"].cell(row=12, column=column).value
                for column in range(1, workbook["Overall Summary"].max_column + 1)
            ],
        )
        self.assertNotIn(
            "Total Revenue",
            [
                workbook["Route Summaries"].cell(row=5, column=column).value
                for column in range(1, workbook["Route Summaries"].max_column + 1)
            ],
        )
        self.assertFalse(any(
            "revenue" in str(cell.value).casefold()
            for worksheet in workbook.worksheets
            for row in worksheet.iter_rows()
            for cell in row
            if cell.value is not None
        ))

    def test_filtered_excel_report_keeps_incomplete_and_cancelled_trips(self):
        trips = [
            trip(1),
            {**trip(2), "status": "awaiting_arrival"},
            {**trip(3), "status": "cancelled"},
        ]
        workbook = load_workbook(build_filtered_trip_excel_report(
            trips,
            {"title": "All Trips", "generated_at": "", "filter_summary": "All trips"},
        ))

        self.assertEqual(workbook["Overall Summary"]["B5"].value, 3)
        all_trips_sheet = workbook["All Trips"]
        self.assertIn("Trips: 3", all_trips_sheet["A10"].value)

    def test_driver_route_matrix_is_in_readable_separate_sheet(self):
        trips = [
            trip(1, driver="Driver A", origin="DAV1", destination="DAV2"),
            trip(3, driver="Driver A", origin="DAV1", destination="DAV2"),
            trip(2, driver="Driver B", origin="DAV1", destination="DAV2"),
            trip(4, driver="Driver B", origin="DAV2", destination="PLAS"),
        ]
        trips[0]["route_number"] = 2
        trips[1]["route_number"] = 2
        trips[2]["route_number"] = 2
        trips[3]["route_number"] = 6
        for item in trips:
            item["route_pair"] = f"{item['origin']} ↔ {item['destination']}"

        workbook = load_workbook(build_filtered_trip_excel_report(
            trips,
            {"title": "All Trips", "generated_at": "", "filter_summary": "All trips"},
        ))
        self.assertNotIn("Summary Per Driver", workbook["All Trips"]["A10"].value or "")
        worksheet = workbook["Summary Per Driver"]
        self.assertIn("Summary Per Driver", worksheet["B1"].value)
        self.assertIn("Summary Per Driver", worksheet["A4"].value)
        self.assertEqual(worksheet["A5"].value, "Driver")
        self.assertEqual(worksheet["B5"].value, "Route 2")
        self.assertEqual(worksheet["B6"].value, "DAV1 → DAV2")
        self.assertEqual(worksheet["C5"].value, "Route 6")
        self.assertEqual(worksheet["C6"].value, "DAV2 → PLAS")
        self.assertEqual(worksheet["D5"].value, "No. of Trips")
        self.assertEqual(worksheet["B5"].fill.fgColor.rgb, "001F4E78")
        self.assertEqual(worksheet["B5"].font.color.rgb, "00FFFFFF")
        self.assertEqual(worksheet["B6"].fill.fgColor.rgb, "00CBD5E1")
        self.assertEqual(worksheet["B6"].font.color.rgb, "00172033")
        self.assertEqual(worksheet["B7"].font.color.rgb, "00172033")
        self.assertEqual(
            [worksheet.cell(row=7, column=column).value for column in range(1, 5)],
            ["Driver A", 2, 0, 2],
        )
        self.assertEqual(
            [worksheet.cell(row=8, column=column).value for column in range(1, 5)],
            ["Driver B", 1, 1, 2],
        )
        self.assertLessEqual(worksheet.max_column, 6)

    def test_driver_route_matrix_splits_after_four_routes(self):
        trips = [
            {
                **trip(route_number, driver="Driver A", origin=f"ORG{route_number}", destination=f"DST{route_number}"),
                "route_number": route_number,
            }
            for route_number in range(1, 6)
        ]
        workbook = load_workbook(build_filtered_trip_excel_report(
            trips,
            {"title": "All Trips", "generated_at": "", "filter_summary": "All trips"},
        ))
        worksheet = workbook["Summary Per Driver"]

        self.assertIn("Routes 1–4", worksheet["A4"].value)
        self.assertEqual(
            [worksheet.cell(row=5, column=column).value for column in range(2, 7)],
            ["Route 1", "Route 2", "Route 3", "Route 4", "No. of Trips"],
        )
        self.assertIn("Routes 5–5", worksheet["A10"].value)
        self.assertEqual(
            [worksheet.cell(row=11, column=column).value for column in range(2, 4)],
            ["Route 5", "No. of Trips"],
        )
        self.assertEqual([page_break.id for page_break in worksheet.row_breaks.brk], [9])
        self.assertLessEqual(worksheet.max_column, 6)

    def test_route_grouping_uses_route_number_when_names_vary(self):
        trips = [
            trip(1, driver="Driver A", origin="DAV1", destination="GENSAN"),
            {**trip(2, driver="Driver B", origin="Davao Bottling Plant 1", destination="GENSAN Distribution Center"), "route_number": 1},
            trip(3, driver="Driver C", origin="DAV2", destination="PLAS"),
        ]
        trips[0]["route_number"] = 1
        trips[2]["route_number"] = 2
        route_groups = group_trip_records_by_route(trips)
        self.assertEqual([group["label"] for group in route_groups], ["Route 1", "Route 2"])
        self.assertEqual([group["origin"] for group in route_groups], ["DAV1", "DAV2"])
        self.assertEqual([len(group["trips"]) for group in route_groups], [2, 1])

    def test_route_grouping_never_uses_route_description_as_label(self):
        trips = [
            {
                **trip(1, origin="Davao Bottling Plant 1", destination="GENSAN Distribution Center"),
                "route_number": None,
                "route_pair": "Davao Bottling Plant 1 → GENSAN Distribution Center",
            },
        ]
        route_groups = group_trip_records_by_route(trips)
        self.assertEqual(route_groups[0]["label"], "Route —")
        self.assertEqual(route_groups[0]["identifier"], "")

    def test_trip_pdf_export_is_generated_with_trip_count_field(self):
        pdf = build_trip_pdf_report(
            self.trips,
            {"title": "All Trips", "generated_at": "", "filter_summary": "All trips"},
        )
        self.assertIsInstance(pdf, BytesIO)
        self.assertTrue(pdf.getvalue().startswith(b"%PDF-"))

    def test_trip_pdf_summary_abbreviates_route_locations(self):
        self.assertEqual(_short_route_location("Davao Bottling Plant 1"), "DAV1")
        self.assertEqual(_short_route_location("GENSAN Distribution Center"), "GENSAN")
        self.assertEqual(_short_route_location("Custom Warehouse"), "Custom Warehouse")

    def test_trip_pdf_starts_route_details_on_a_new_page(self):
        pdf = build_trip_pdf_report(
            [trip(1, origin="DAV1", destination="DAV2")],
            {"title": "All Trips", "generated_at": "", "filter_summary": "All trips"},
        )
        page_count = len(re.findall(rb"/Type\s*/Page\b", pdf.getvalue()))
        self.assertEqual(page_count, 2)


if __name__ == "__main__":
    unittest.main()
