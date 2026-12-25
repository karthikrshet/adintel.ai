"""Clicks through AdIntel like a person would.

python scripts/click_through.py http://localhost:3000          a server without accounts
python scripts/click_through.py http://localhost:8000/x --demo only the pages that need no server
"""

from __future__ import annotations

import argparse
import datetime
import tempfile
from pathlib import Path

from playwright.sync_api import Browser, Page, expect, sync_playwright

VIEWS = ["", "campaigns", "ads", "budget", "results", "data", "settings"]
PASSWORD = "a password for this test"


def export() -> Path:
    """What Meta exports: one line per day. The page of one campaign breaks a week ago."""
    lines = ["Day,Campaign name,Amount spent (INR),Impressions,Link clicks,Purchases,Purchases conversion value"]
    today = datetime.date.today()
    for ago in range(28, 0, -1):
        day = today - datetime.timedelta(days=ago)
        sales = 24 if ago > 7 else 9
        lines.append(f"{day},Sarees,6000,40000,{800 + ago % 5},{sales},{sales * 1500}")
        lines.append(f"{day},Kurtas,4000,30000,{600 + ago % 7},4,2400")
        lines.append(f"{day},Our name,1000,5000,{400 + ago % 3},14,21000")
    file = Path(tempfile.mkdtemp()) / "meta-export.csv"
    file.write_text("\n".join(lines), encoding="utf-8")
    return file


def watch(page: Page, problems: list[str]) -> None:
    """Collects errors. A 401 is none: that is what somebody without a login is supposed to get."""
    page.on("pageerror", lambda error: problems.append(f"{page.url}: {error}"))
    page.on(
        "console",
        lambda m: problems.append(f"{page.url}: {m.text}") if m.type == "error" and "401" not in m.text else None,
    )
    page.on(
        "response",
        lambda r: problems.append(f"{r.status} {r.url}") if r.status >= 500 else None,
    )


def fits_a_phone(page: Page, address: str) -> None:
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(address)
    page.wait_for_selector("h1")
    page.wait_for_timeout(200)
    width = page.evaluate("document.documentElement.scrollWidth")
    assert width <= 390, f"{address} is {width} pixels wide on a phone"
    page.set_viewport_size({"width": 1280, "height": 900})


def load(page: Page, file: Path) -> None:
    page.get_by_label("Choose an export").set_input_files(file)
    expect(page.locator(".found")).to_contain_text("84 lines, 3 campaigns")
    page.get_by_role("button", name="Load it").click()


def demo(page: Page, base: str, file: Path) -> None:
    page.goto(f"{base}/")
    expect(page.locator(".stage")).to_contain_text("Repair the page")
    page.get_by_role("button", name="Summer dresses, new customers").click()
    expect(page.locator(".stage")).to_contain_text("Bring a new ad")
    page.get_by_role("link", name="Look at a made-up shop").click()
    expect(page.get_by_role("heading", name="6 things to do")).to_be_visible()
    page.get_by_role("button", name="I did it").first.click()
    expect(page.get_by_role("heading", name="5 things to do")).to_be_visible()
    page.get_by_placeholder("Why did the result change?").fill("Where do I lose money?")
    page.get_by_role("button", name="Ask", exact=True).click()
    expect(page.locator("main")).to_contain_text("Broad test, home textiles")

    menu = page.get_by_role("navigation", name="Screens")
    menu.get_by_role("link", name="Campaigns").click()
    page.get_by_label("Search").fill("linen")
    expect(page.locator("tbody tr")).to_have_count(1)
    page.get_by_role("link", name="Linen shirts, search").click()
    expect(page.get_by_role("heading", name="Repair the page")).to_be_visible()
    page.go_back()
    expect(page.get_by_role("heading", name="Campaigns")).to_be_visible()
    menu.get_by_role("link", name="Ads").click()
    page.locator("textarea").first.fill("Are you overweight? Lose 10 kg in 3 weeks!")
    expect(page.locator("main")).to_contain_text("Talks about something personal of the reader")
    menu.get_by_role("link", name="Budget").click()
    page.get_by_label("Money a day").fill("120")
    expect(page.locator(".outcome")).to_contain_text("profit a week")
    menu.get_by_role("link", name="Results").click()
    expect(page.locator("main")).to_contain_text("Linen shirts, search")
    menu.get_by_role("link", name="Data").click()
    load(page, file)
    expect(page.locator("main")).to_contain_text("Sarees")
    expect(page.locator("main")).to_contain_text("Repair the page")

    fits_a_phone(page, f"{base}/")
    for view in VIEWS:
        fits_a_phone(page, f"{base}/demo?view={view}")


def server(browser: Browser, page: Page, base: str, file: Path, problems: list[str]) -> None:
    page.goto(f"{base}/login")
    page.get_by_label("Name").fill("Asha")
    page.get_by_label("Email").fill("asha@example.com")
    page.get_by_label("Password").fill(PASSWORD)
    page.get_by_role("button", name="Make the account").click()
    expect(page.get_by_role("heading", name="Your workspaces")).to_be_visible()
    page.get_by_label("Name").fill("Saree shop")
    page.get_by_label("Currency of the ad accounts").select_option("INR")
    page.get_by_role("button", name="Make it").click()
    expect(page.locator("main")).to_contain_text("There is no data yet")
    space = page.url.split("?")[0]
    load(page, file)
    menu = page.get_by_role("navigation", name="Screens")
    sarees = page.locator(".todo li").filter(has_text="Sarees")
    expect(sarees).to_contain_text("Repair the page")
    sarees.get_by_role("button", name="I did it").click()
    expect(sarees).to_have_count(0)
    page.reload()
    expect(page.locator(".todo li").filter(has_text="Kurtas")).to_be_visible()
    expect(page.locator(".todo li").filter(has_text="Sarees")).to_have_count(0)

    menu.get_by_role("link", name="Settings").click()
    page.get_by_label("What is left of 100 in sales").fill("45")
    page.get_by_role("button", name="Save").first.click()
    expect(page.get_by_role("status").filter(has_text="Saved")).to_be_visible()
    page.get_by_label("Invite somebody as").select_option("viewer")
    page.get_by_role("button", name="Make a link").click()
    link = page.locator("code").inner_text()
    expect(page.get_by_label("Invite somebody as")).to_have_value("viewer")

    # Somebody else, in another browser.
    other = browser.new_context().new_page()
    watch(other, problems)
    other.goto(link)
    other.get_by_label("Name").fill("Ben")
    other.get_by_label("Email").fill("ben@example.com")
    other.get_by_label("Password").fill(PASSWORD)
    other.get_by_role("button", name="Make the account").click()
    other.get_by_role("link", name="Saree shop").click()
    expect(other.locator(".todo li").filter(has_text="Kurtas")).to_be_visible()
    expect(other.get_by_role("button", name="I did it")).to_have_count(0)

    # Without an invitation, nobody gets in.
    stranger = browser.new_context().new_page()
    stranger.goto(f"{base}/login")
    expect(stranger.locator("main")).to_contain_text("New accounts need an invitation")
    stranger.goto(space)
    expect(stranger.get_by_role("heading", name="Log in")).to_be_visible()

    for view in VIEWS:
        fits_a_phone(page, f"{space}?view={view}")
    page.goto(f"{base}/start")
    page.get_by_role("button", name="Log out", exact=True).click()
    page.wait_for_url(f"{base}/")
    page.goto(space)
    expect(page.get_by_role("heading", name="Log in")).to_be_visible()


def main() -> None:
    args = argparse.ArgumentParser()
    args.add_argument("base")
    args.add_argument("--demo", action="store_true")
    args.add_argument("--browser")
    options = args.parse_args()
    base = options.base.rstrip("/")
    problems: list[str] = []
    with sync_playwright() as play:
        browser = play.chromium.launch(executable_path=options.browser, args=["--no-sandbox"])
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        watch(page, problems)
        file = export()
        demo(page, base, file)
        if not options.demo:
            server(browser, page, base, file, problems)
        browser.close()
    assert not problems, "\n".join(problems)
    print("Everything works")


if __name__ == "__main__":
    main()
