"""Optional browser smoke test. Start both local servers first.
Install playwright and a Chromium binary: pip install playwright; playwright install chromium.
Set CHROMIUM_EXECUTABLE to use a preinstalled binary if needed.
"""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.getenv("CHROMIUM_EXECUTABLE"),
        headless=True,
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    )
    page = browser.new_page(viewport={"width":1440, "height":1050})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(os.getenv("SMOKE_URL","http://127.0.0.1:5173/"), wait_until="domcontentloaded")
    page.get_by_text("Demo mode", exact=True).wait_for(timeout=15000)
    page.get_by_role("button",name="Analyze routes").click()
    page.get_by_text("Recommendation ready",exact=True).wait_for(timeout=20000)
    assert page.locator(".route-card").count()==3
    assert page.locator(".maplibregl-canvas").count()==1
    page.get_by_role("slider",name="Forecast hour").fill("24")
    assert page.get_by_text("+24h",exact=True).is_visible()
    page.locator(".checkpoint-button").nth(1).click()
    assert page.locator(".checkpoint-detail").is_visible()
    page.set_viewport_size({"width":390,"height":844})
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    assert not errors, errors
    browser.close()
    print("Browser smoke test passed.")
