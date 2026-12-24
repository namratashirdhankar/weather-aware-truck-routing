"""Browser regression test against a running demo API and frontend.
Install playwright and a Chromium binary: pip install playwright; playwright install chromium.
Set CHROMIUM_EXECUTABLE to use a preinstalled binary; SMOKE_URL to set the app URL.
Set SMOKE_SCREENSHOTS to a directory to capture desktop and mobile views.
"""
import json
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("SMOKE_URL", "http://127.0.0.1:5173/")
SCREENSHOTS = os.getenv("SMOKE_SCREENSHOTS")
API = "**/api/routes/analyze/"

def screenshot(page, name):
    if SCREENSHOTS:
        path = Path(SCREENSHOTS)
        path.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(path / name), full_page=True, animations="disabled")

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.getenv("CHROMIUM_EXECUTABLE"),
        headless=True,
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    )
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    # Deliberately simulate tile downtime so the test has no external map dependency.
    page.route("https://basemaps.cartocdn.com/**", lambda route: route.abort())
    page.goto(BASE, wait_until="domcontentloaded")
    expect(page.get_by_text("Demo mode", exact=True)).to_be_visible(timeout=15000)
    analyze = page.get_by_role("button", name="Analyze routes")
    slider = page.get_by_role("slider", name="Forecast hour")
    overlay = page.get_by_role("checkbox", name="Weather overlay")
    expect(slider).to_be_disabled()
    expect(page.get_by_text("Plan your route", exact=True)).to_be_visible()
    expect(page.get_by_label("Origin")).to_be_disabled()
    screenshot(page, "01-initial-desktop.png")

    # Failure recovery: retain the form and allow retry after a server error.
    page.route(API, lambda route: route.fulfill(status=502, content_type="application/json", body='{"detail":"Weather service temporarily unavailable."}'), times=1)
    analyze.click()
    expect(page.get_by_role("alert")).to_contain_text("Weather service temporarily unavailable.")
    expect(analyze).to_be_enabled()
    with page.expect_response(lambda r: "/api/routes/analyze/" in r.url and r.status == 200) as response:
        analyze.click()
    data = response.value.json()
    expect(page.locator(".route-card")).to_have_count(3)
    expect(page.locator(".route-card.selected")).to_contain_text("Recommended")
    expect(page.get_by_role("alert")).to_have_count(0)
    expect(page.locator(".maplibregl-canvas")).to_have_count(1)
    expect(page.get_by_role("button", name="Fit routes")).to_be_visible(timeout=15000)
    expect(page.get_by_text("Basemap unavailable; route geometry and forecast remain visible.")).to_be_visible(timeout=10000)
    expect(slider).to_be_enabled()
    expect(page.get_by_role("button", name="Show details", exact=False)).to_be_visible()
    expect(page.locator(".checkpoint-table")).to_have_count(0)
    screenshot(page, "02-results-desktop.png")

    # Forecast controls: frame selection, playback, disabling/re-enabling the overlay.
    slider.fill("24")
    expect(page.get_by_text("+24h", exact=True)).to_be_visible()
    recommended_before = page.locator(".route-card.selected").inner_text()
    slider.fill("48")
    expect(page.get_by_text("+48h", exact=True)).to_be_visible()
    assert page.locator(".route-card.selected").inner_text() == recommended_before
    page.get_by_role("button", name="Play forecast").click()
    expect(page.get_by_role("button", name="Pause forecast")).to_be_visible()
    overlay.uncheck()
    expect(slider).to_be_disabled()
    expect(page.get_by_role("button", name="Play forecast")).to_be_disabled()
    overlay.check()
    expect(slider).to_be_enabled()
    slider.fill("0")

    # Change the selected route and open/close checkpoint details.
    alternate = page.get_by_role("button", name="Route 1", exact=False).filter(has=page.locator(".route-time"))
    alternate.click()
    expect(alternate).to_have_attribute("aria-pressed", "true")
    expect(page.get_by_role("button", name="Route 1 checkpoints", exact=False)).to_be_visible()
    page.get_by_role("button", name="Show details", exact=False).click()
    expect(page.locator(".checkpoint-button")).to_have_count(len(data["routes"][0]["checkpoints"]))
    page.locator(".checkpoint-button").nth(1).click()
    expect(page.locator(".checkpoint-detail")).to_be_visible()
    expect(page.locator(".checkpoint-detail")).to_contain_text("Checkpoint at 25 mi")
    page.get_by_role("button", name="Hide details", exact=False).click()
    expect(page.locator(".checkpoint-table")).to_have_count(0)
    page.get_by_role("button", name="Fit routes").click()

    # Form changes mark prior results stale and are sent through the real demo API.
    page.get_by_label("Cargo weight").fill("41000")
    page.locator(".segment-control").get_by_role("button", name="10 mi", exact=True).click()
    expect(page.get_by_text("Trip changed — analyze again")).to_be_visible()
    with page.expect_response(lambda r: "/api/routes/analyze/" in r.url and r.status == 200) as response:
        analyze.click()
    request = response.value.request.post_data_json
    refreshed = response.value.json()
    assert request["load_weight_lbs"] == 41000
    assert request["checkpoint_interval_miles"] == 10
    assert len(refreshed["routes"][0]["checkpoints"]) > len(data["routes"][0]["checkpoints"])
    expect(page.get_by_text("Trip changed — analyze again")).to_have_count(0)
    expect(page.locator(".route-card.selected")).to_contain_text("Recommended")

    # Responsive layout: viewport doesn't overflow and primary functionality remains usable.
    page.set_viewport_size({"width": 390, "height": 844})
    page.evaluate("window.scrollTo(0, 0)")
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    expect(analyze).to_be_visible()
    screenshot(page, "03-results-mobile.png")
    page.get_by_role("button", name="Show details", exact=False).click()
    expect(page.locator(".checkpoint-table")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    # Validate the final supported spacing and the native invalid-load guard.
    page.get_by_label("Cargo weight").fill("-1")
    assert page.get_by_label("Cargo weight").evaluate("(el) => !el.validity.valid")
    page.get_by_label("Cargo weight").fill("35000")
    page.locator(".segment-control").get_by_role("button", name="50 mi", exact=True).click()
    with page.expect_response(lambda r: "/api/routes/analyze/" in r.url and r.status == 200) as response:
        analyze.click()
    coarse = response.value.json()
    assert response.value.request.post_data_json["checkpoint_interval_miles"] == 50
    assert len(coarse["routes"][0]["checkpoints"]) < len(data["routes"][0]["checkpoints"])

    # Mock a response with no eligible route: the UI must not label a route recommended.
    blocked = {**coarse, "recommended_route_id": None}
    blocked["routes"] = [{**route, "forecast_complete": False} for route in coarse["routes"]]
    page.route(API, lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(blocked)), times=1)
    analyze.click()
    expect(page.get_by_text("No eligible route.", exact=False)).to_be_visible()
    expect(page.locator(".tag.good")).to_have_count(0)
    expect(page.locator(".tag.warning")).to_have_count(3)
    assert not errors, errors
    browser.close()
    print("Browser regression passed: analysis, failure/retry, map fallback, forecast controls, route selection, checkpoints, all three spacings, invalid weight, no eligible route, and mobile layout.")
