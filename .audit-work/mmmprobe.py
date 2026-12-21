import io

src = 'scripts/test-mmm-board-browser.mjs'
s = io.open(src, encoding='utf-8').read()

# after browser launch, instrument the first caseRun page: capture console + errors,
# then after the Alpha Signs wait would happen, dump state. Simplest: replace the first wait.
old = 'await page.getByText("Alpha Signs").waitFor();'
new = '''page.on("console", (msg) => { if (msg.type() === "error" || msg.type() === "warning") console.log("PGCONSOLE:", msg.type(), msg.text().slice(0, 220)); });
      for (let probeTick = 0; probeTick < 10; probeTick++) {
        const probeState = await page.evaluate(() => {
          return JSON.stringify({
            bodyLen: document.body.innerText.length,
            alpha: document.body.innerText.includes("Alpha Signs"),
            beta: document.body.innerText.includes("Beta Retail"),
            headings: [...document.querySelectorAll("h1,h2")].map(h => (h.textContent || "").trim().slice(0, 40)).slice(0, 4),
            bodySample: document.body.innerText.slice(0, 200).replace(/\\s+/g, " "),
          });
        });
        console.log("MTICK" + probeTick + ":", probeState);
        await page.waitForTimeout(900);
      }
      console.log("MREADS:", JSON.stringify({ listReads: fixture.listReads }));
      throw new Error("PROBE-STOP");
      await page.getByText("Alpha Signs").waitFor();'''

count = s.count(old)
print('anchor count:', count)
if count:
    s = s.replace(old, new, 1)
    io.open('.audit-work/mmmprobe.mjs', 'w', encoding='utf-8', newline='').write(s)
    print('mmmprobe written')
