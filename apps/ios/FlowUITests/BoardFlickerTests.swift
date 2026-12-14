import XCTest

// Drives the board the way a person does, slowly, so a screen recording shows any jump or flicker:
// switch columns from the strip, swipe between columns, open a card and come back, leave the tab and
// return. Run against a local Flow server (FLOW_TEST_SERVER, default http://localhost:4391) in local mode.
final class BoardFlickerTests: XCTestCase {
    private var server: String {
        ProcessInfo.processInfo.environment["FLOW_TEST_SERVER"] ?? "http://127.0.0.1:4391"
    }

    func testBoardInteractions() throws {
        let app = XCUIApplication()
        app.launchArguments = ["-server", server, "-autoSignIn", "YES", "-startTab", "board"]
        app.launch()
        let pause = { (s: Double) in Thread.sleep(forTimeInterval: s) }
        pause(4)

        // The column strip.
        for name in ["UAT", "Blocked", "Requests", "Doing"] {
            let chip = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
            if chip.waitForExistence(timeout: 3) { chip.tap(); pause(0.8) }
        }
        // Quick taps through every column, back and forth.
        for name in ["Requests", "Doing", "Blocked", "UAT", "Done", "Blocked", "Doing"] {
            let chip = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
            if chip.waitForExistence(timeout: 3) { chip.tap(); pause(0.4) }
        }
        // Scrolling the list.
        app.swipeUp(); pause(0.6); app.swipeDown(); pause(0.6)
        // Open a card, toggle editor Write/Preview, then return.
        let card = app.staticTexts["Integrate Isometric Office & 3D Yacht worlds"].firstMatch
        if card.waitForExistence(timeout: 4) {
            card.tap(); pause(1.5)
            let editBtn = app.navigationBars.buttons["Edit"].firstMatch
            if editBtn.waitForExistence(timeout: 3) {
                editBtn.tap(); pause(1.0)
                let previewBtn = app.buttons["Preview"].firstMatch
                XCTAssertTrue(previewBtn.waitForExistence(timeout: 3), "Editor must offer Markdown Preview switch")
                previewBtn.tap(); pause(0.8)
                app.navigationBars.buttons["Cancel"].firstMatch.tap(); pause(0.8)
            }
            app.navigationBars.buttons.element(boundBy: 0).tap(); pause(1.0)
        }
        // Switch across all main tabs including Agents & Virtual Worlds.
        if app.tabBars.buttons["Inbox"].exists {
            app.tabBars.buttons["Inbox"].tap(); pause(1.0)
            app.tabBars.buttons["Map"].tap(); pause(1.0)
            app.tabBars.buttons["Agents"].tap(); pause(1.2)
            let officeBtn = app.buttons["Office"].firstMatch
            if officeBtn.waitForExistence(timeout: 3) {
                officeBtn.tap(); pause(2.5)
            }
            let yachtBtn = app.buttons["Yacht"].firstMatch
            if yachtBtn.waitForExistence(timeout: 3) {
                yachtBtn.tap(); pause(2.5)
            }
            app.tabBars.buttons["Board"].tap(); pause(1.0)
        }
    }
}
