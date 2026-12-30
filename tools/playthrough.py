"""Offline campaign UI regression. Requires Playwright for Python and Chrome."""
from argparse import ArgumentParser
from pathlib import Path
from playwright.sync_api import sync_playwright

BUNDLE = Path(__file__).resolve().parents[1] / "dist" / "光学学徒手札-九关合集.html"
# Observe rendered positions only. The driver plays through normal DOM controls
# and browser pointer events, with no production test API or state mutation.
OBSERVER = """
document.addEventListener('DOMContentLoaded', () => {
  const renderer = window.OA.Renderer;
  const draw = renderer.render;
  renderer.render = function(ctx, state, level, opts) {
    const p = state.player, l = state.lens;
    window.playFrame = {
      key: level.key, x: p.x, y: p.y, cam: opts.cameraX,
      lx: l.x, ly: l.y, m: l.m, rack: l.inRack, facing: p.facing,
      floor: p.support?.sourceId, room: state.room, won: state.won,
      busy: p.walking || p.falling || l.dragging || !!opts.introOverview,
      moves: state.history.length
    };
    return draw.apply(this, arguments);
  };
});
"""


class Playthrough:
    def __init__(self, browser, touch):
        size = (844, 390) if touch else (1366, 768)
        self.touch = touch
        self.context = browser.new_context(
            viewport=dict(width=size[0], height=size[1]), offline=True,
            is_mobile=touch, has_touch=touch, device_scale_factor=1,
        )
        self.page = self.context.new_page()
        self.page.set_default_timeout(12000)
        self.page.add_init_script(OBSERVER)
        self.errors = []
        self.page.on("pageerror", lambda err: self.errors.append(str(err)))
        self.page.goto(BUNDLE.as_uri())

    def press(self, selector):
        button = self.page.locator(selector)
        button.tap() if self.touch else button.click()

    def frame(self, key, moves):
        self.page.wait_for_function(
            "([k,n]) => window.playFrame?.key === k && playFrame.moves >= n && !playFrame.busy",
            arg=[key, moves],
        )
        # The camera can still be moving after the player has stopped.
        self.page.evaluate("window.panSample = null")
        self.page.wait_for_function("""() => {
          const now = performance.now();
          const last = window.panSample;
          if (!last || last.x !== playFrame.cam) {
            window.panSample = {x: playFrame.cam, at: now};
            return false;
          }
          return now - last.at > 130;
        }""")
        return self.page.evaluate("playFrame")

    def swipe(self, start, end):
        if not self.touch:
            self.page.mouse.move(*start)
            self.page.mouse.down()
            self.page.mouse.move(*end, steps=8)
            self.page.mouse.up()
            return
        session = self.context.new_cdp_session(self.page)

        def send(kind, points):
            session.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})

        send("touchStart", [dict(x=start[0], y=start[1])])
        for i in range(1, 9):
            x, y = [a + (b - a) * i / 8 for a, b in zip(start, end)]
            send("touchMove", [dict(x=x, y=y)])
        send("touchEnd", [])
        session.detach()

    def act(self, action, state):
        rect = self.page.locator("#stageCanvas").bounding_box()
        cam = state["cam"]

        def position(x, y):
            assert 0 <= x - cam <= 1280 and 0 <= y <= 720, ("offscreen", x, y, cam)
            return (rect["x"] + (x - cam) * rect["width"] / 1280,
                    rect["y"] + y * rect["height"] / 720)

        op = action["op"]
        if op == "dragLens":
            # Prefer the handle, then a visible edge or an interior grip.
            radius = self.radius
            knob = (radius + 36) / 2 ** 0.5
            grips = [(knob, knob), (0, -radius), (0, radius), (-radius, 0), (radius, 0),
                     (-140, 140), (140, -140), (-140, -140), (0, -100), (0, 88), (-70, -60), (0, 0)]
            for dx, dy in grips:
                start = state["lx"] + dx, state["ly"] + dy
                end = action["x"] + dx, action["y"] + dy
                if all(8 <= x - cam <= 1272 and 8 <= y <= 712 for x, y in (start, end)):
                    self.swipe(position(*start), position(*end))
                    return
            raise AssertionError("No accessible grip")
        if op == "rackLens":
            self.press("#btnRack")
        elif op == "usePassage":
            self.press("#btnRoom")
        elif op == "mountLens" and action["mountId"] != "free":
            self.press('.socket-btn[data-mount-id="' + action["mountId"] + '"]')
        elif op in ("mountLens", "clickWalk"):
            if op == "mountLens":
                if "m" in action:
                    self.press(f'.lens-opt-btn[data-m="{action["m"]}"]')
                else:
                    self.press('.socket-btn[data-mount-id="free"]')
            pt = position(action["x"], action["y"])
            self.page.touchscreen.tap(*pt) if self.touch else self.page.mouse.click(*pt)
        else:
            raise ValueError(action)

    def run(self):
        levels = self.page.evaluate("OA_INLINE_LEVELS.levels")
        assert len(levels) == 9
        for idx, level in enumerate(levels):
            self.press("#btnWinNext" if idx else "#btnCoverStart")
            key = level["key"]
            self.radius = level["initialLens"]["r"]
            state = self.frame(key, 0)
            for num, action in enumerate(level["solution"], 1):
                try:
                    self.act(action, state)
                    state = self.frame(key, num)
                    if self.touch and num == len(level["solution"]) // 2:
                        self.page.reload()
                        restored = self.frame(key, num)
                        # The resumed camera may select a different valid overlap zone.
                        for prop in state.keys() - {"cam"}:
                            assert restored[prop] == state[prop], (prop, restored, state)
                        state = restored
                except Exception as err:
                    actual = self.page.evaluate("window.playFrame")
                    raise AssertionError((key, num, action, actual, self.errors)) from err
            assert state["won"], (key, state)
            print("PASS", key, state["moves"], flush=True)
        # The final print finishes spreading before the ending is revealed.
        self.page.locator("#finaleCard").wait_for(state="visible")
        assert not self.errors, self.errors
        print("PASS 9/9", "touch + reload" if self.touch else "mouse", flush=True)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--touch", action="store_true", help="Use a phone viewport and reload midway through each level")
    parser.add_argument("--browser", default="chrome", choices=["chrome", "msedge", "chromium"])
    options = parser.parse_args()
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel=options.browser, headless=True)
        Playthrough(chrome, options.touch).run()
        chrome.close()
