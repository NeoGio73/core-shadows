"""End-to-end test of the page in a headless browser: Explore, both modules, the completion code,
the summary, the instructor checker and the module resets.

Needs: pytest, playwright (and `python -m playwright install chromium`, or set CHROME_PATH to a Chrome binary).
The 3D view runs on the software renderer (SwiftShader), so no graphics card is needed.
"""
import functools
import http.server
import os
import threading
from pathlib import Path

import pytest

playwright = pytest.importorskip("playwright.sync_api")
DOCS = Path(__file__).resolve().parents[1] / "docs"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
ANSWER1 = "The Siberian lobe is winning because the Canadian lobe weakened, so the pole moved toward Siberia."
ANSWER2 = "The reversed patches point the other way, so they cancel part of the field above them at the surface."


@pytest.fixture(scope="module")
def base_url():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(DOCS))
    handler.log_message = lambda *a, **k: None
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()


@pytest.fixture(scope="module")
def browser():
    with playwright.sync_playwright() as p:
        kw = {"args": ARGS}
        if os.environ.get("CHROME_PATH"):
            kw["executable_path"] = os.environ["CHROME_PATH"]
        b = p.chromium.launch(**kw)
        yield b
        b.close()


def open_page(browser, url, block_storage=False):
    ctx = browser.new_context(viewport={"width": 1280, "height": 860}, accept_downloads=True)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    if block_storage:   # like a D2L frame that blocks localStorage
        page.add_init_script("Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError')}})")
    page.goto(url)
    page.wait_for_function("window.__ready === true", timeout=90_000)
    return page, errors


def scrub(page, lo, hi):
    page.evaluate("""([lo, hi]) => { const s = document.getElementById('slider');
        for (let i = lo; i <= hi; i++) { s.value = String(i); s.dispatchEvent(new Event('input')); } }""", [lo, hi])


def click_globe(page, lat, lon, r, changed):
    """Click the globe at a latitude and longitude; wait for the camera to settle and retry if the click is missed."""
    for _ in range(4):
        page.wait_for_timeout(600)
        page.mouse.click(*page.evaluate(f"window.__screen({lat}, {lon}, {r})"))
        page.wait_for_timeout(200)
        if page.evaluate(changed):
            return
    raise AssertionError("the click on the globe did not register")


def done(page, module):
    return page.evaluate(f"[...document.querySelectorAll('#{module} ol.steps li')].map(l => l.classList.contains('done'))")


def finish_module1(page, by_keyboard=False):
    page.click("[data-mode=m1]")
    page.click("#vCore"); scrub(page, 0, 84)
    page.click("#vSurface"); scrub(page, 0, 84)
    page.fill("#ans3", ANSWER1); page.click("#save3")
    if by_keyboard:
        page.fill("#fcLat", "85"); page.fill("#fcLon", "140"); page.click("#fcPlace")
    else:
        click_globe(page, 85, 140, 1, "!document.getElementById('lock4').disabled")
    page.click("#lock4"); page.click("#reveal5")


def finish_module2(page, by_keyboard=False):
    page.click("[data-mode=m2]")
    scrub(page, 0, 104)
    page.select_option("#q2a", "shrank"); page.select_option("#q2b", "west"); page.click("#check2")
    assert "Not quite" in page.inner_text("#hint2")
    page.select_option("#q2a", "grew"); page.click("#check2")
    assert page.inner_text("#hint2").startswith("Right.")
    if by_keyboard:
        page.fill("#tapLat", "-30"); page.fill("#tapLon", "15"); page.click("#tapPlace")
    else:
        click_globe(page, -30, 15, 3485 / 6371.2, "document.getElementById('hint3b').textContent !== ''")
    assert page.inner_text("#hint3b").startswith("Yes")
    page.fill("#ans4", ANSWER2); page.click("#save4")


def test_explore_views(browser, base_url):
    page, errors = open_page(browser, base_url + "/index.html?fresh&tier=low&year=2025")
    assert page.inner_text("#year") == "2025"
    assert "85.7°N" in page.inner_text("#pos")
    assert "21.1%" in page.inner_text("#saaArea")
    page.click("#vCore")
    assert page.inner_text("#t0") == "−800"
    page.evaluate("const d = document.getElementById('depth'); d.value = '100'; d.dispatchEvent(new Event('input'))")
    assert "Earth's surface" in page.inner_text("#legendLabel")
    assert not errors


def test_both_modules_code_summary_and_checker(browser, base_url):
    page, errors = open_page(browser, base_url + "/index.html?fresh&tier=low")
    finish_module1(page)
    assert done(page, "m1") == [True] * 5
    assert "7 km off" in page.inner_text("#results")
    assert page.is_hidden("#codeBox")
    finish_module2(page)
    assert done(page, "m2") == [True] * 4
    assert page.is_visible("#codeBox")
    page.fill("#d2l", "JSmith12"); page.click("#d2lGo")
    code = page.inner_text("#codeOut .code")
    assert code.startswith("CS-") and len(code) == 12
    with page.expect_download() as dl:
        page.click("#dlSum")
    text = Path(dl.value.path()).read_text()
    assert code in text and ANSWER1 in text and ANSWER2 in text and "grew" in text
    # the built-in instructor check accepts the code and rejects a changed one
    page.click("#instr summary")
    page.fill("#chkUser", "jsmith12"); page.fill("#chkCode", code.lower()); page.click("#chkGo")
    assert page.inner_text("#chkOut").startswith("Valid")
    page.fill("#chkCode", code[:-1] + ("A" if code[-1] != "A" else "B")); page.click("#chkGo")
    assert page.inner_text("#chkOut").startswith("Not valid")
    assert not errors


def test_keyboard_only_and_resets_without_storage(browser, base_url):
    page, errors = open_page(browser, base_url + "/index.html?tier=low", block_storage=True)
    finish_module1(page, by_keyboard=True)
    finish_module2(page, by_keyboard=True)
    assert page.is_visible("#codeBox")
    page.click("#restart2")   # Module 2 starts over; Module 1 is kept even with no storage
    assert page.evaluate("document.querySelector('#modes .on').dataset.mode") == "m2"
    assert done(page, "m2") == [False] * 4 and done(page, "m1") == [True] * 5
    assert page.input_value("#ans4") == "" and page.is_hidden("#codeBox")
    page.click("[data-mode=m1]"); page.click("#restart1")
    assert done(page, "m1") == [False] * 5 and page.inner_text("#fcInfo") == "No forecast yet."
    assert page.get_attribute("#vSurface", "aria-pressed") in ("true", "false")
    assert not errors


def test_open_module_from_address(browser, base_url):
    page, errors = open_page(browser, base_url + "/index.html?fresh&tier=low&mode=m2")
    assert page.evaluate("document.querySelector('#modes .on').dataset.mode") == "m2"
    assert not errors
