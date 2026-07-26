// Weekbeat — Scriptable home/lock-screen widget.
//
// Shows the current routine block and what's next, with a progress bar for the
// time remaining. It reads the public `/now/:token` endpoint (spec §9), which
// does the time math server-side so this stays tiny.
//
// Setup:
//   1. Install Scriptable (App Store) and paste this file into a new script.
//   2. Set BASE_URL to your deployed backend and TOKEN to the routine's
//      publicToken (Routine settings can rotate it).
//   3. Add a Scriptable widget to the home/lock screen and pick this script.
//
// The `/now/:token` response shape:
//   { current: Block | null, next: Block | null, remainingMin: number }
//   Block = { name: string, icon: string, color: string, startMin: number, durationMin: number }

const BASE_URL = "https://xibxqmqzpnsjxscywxfd.supabase.co/functions/v1"; // Supabase Edge Functions base
const TOKEN = "YOUR-PUBLIC-TOKEN"; // routine.publicToken (Routine settings can rotate it)

const fmt = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

async function load() {
  const req = new Request(`${BASE_URL}/now/${TOKEN}`);
  req.timeoutInterval = 8;
  return req.loadJSON();
}

function build(data) {
  const w = new ListWidget();
  w.backgroundColor = new Color("#0f1830");
  w.setPadding(14, 14, 14, 14);

  const { current, next, remainingMin } = data;

  if (current) {
    const title = w.addText(`${current.icon} ${current.name}`.trim());
    title.font = Font.semiboldSystemFont(16);
    title.textColor = Color.white();

    const sub = w.addText(
      `${fmt(current.startMin)}–${fmt(current.startMin + current.durationMin)} · ${remainingMin} min left`,
    );
    sub.font = Font.systemFont(11);
    sub.textColor = new Color("#94a3b8");

    w.addSpacer(6);
    progressBar(w, 1 - remainingMin / current.durationMin, current.color);
  } else {
    const idle = w.addText("Nothing scheduled");
    idle.font = Font.semiboldSystemFont(15);
    idle.textColor = new Color("#cbd5e1");
  }

  if (next) {
    w.addSpacer(8);
    const up = w.addText(`Next: ${next.icon} ${next.name} at ${fmt(next.startMin)}`.trim());
    up.font = Font.systemFont(11);
    up.textColor = new Color("#94a3b8");
  }

  // Hint iOS to refresh in ~10 min (best-effort; the OS decides).
  w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);
  return w;
}

function progressBar(widget, fraction, color) {
  const width = 260;
  const height = 6;
  const ctx = new DrawContext();
  ctx.size = new Size(width, height);
  ctx.opaque = false;
  ctx.respectScreenScale = true;

  const track = new Path();
  track.addRoundedRect(new Rect(0, 0, width, height), 3, 3);
  ctx.addPath(track);
  ctx.setFillColor(new Color("#334155"));
  ctx.fillPath();

  const done = Math.max(0, Math.min(1, fraction));
  if (done > 0) {
    const fill = new Path();
    fill.addRoundedRect(new Rect(0, 0, width * done, height), 3, 3);
    ctx.addPath(fill);
    ctx.setFillColor(new Color(color || "#93b4ff"));
    ctx.fillPath();
  }
  widget.addImage(ctx.getImage());
}

let widget;
try {
  widget = build(await load());
} catch (e) {
  widget = new ListWidget();
  widget.backgroundColor = new Color("#0f1830");
  const err = widget.addText("Weekbeat unreachable");
  err.font = Font.systemFont(12);
  err.textColor = new Color("#fca5a5");
}

if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  widget.presentMedium();
}
Script.complete();
