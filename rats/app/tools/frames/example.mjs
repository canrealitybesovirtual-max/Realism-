// Open the door, give a treat, pick a rat up and set it on the bed: through the buttons and the pointer, as a player does.
//   tools/gate.sh browser node tools/frames.mjs tools/frames/example.mjs --stub --out /tmp/look
export default async ({ ev, strip }) => {
  await ev(() => {
    for (const r of Object.values(g.state.rats)) r.trust = 0.8;
    g.run(0.5);
    g.press(/cage/i);
    g.run(1.5);
    g.mark('OPEN THE DOOR');
    g.press('Open the door');
    g.until(() => !g.busy, 5);
    g.run(1);
    g.mark('GIVE A TREAT');
    g.player.setTool('treat');
    // Shown to whoever is out in the open, again when that one has gone on.
    const rt = id => g.minds.runtimes.get(id),
      out = id => g.world.cover(rt(id).body.pos, 'cage') < 0.7 && rt(id).body.mode === 'ground';
    let who = null,
      t = 0;
    g.until(
      () => (who = Object.keys(g.state.rats).find(id => rt(id).act.holding === 'treat')),
      60,
      () => {
        if (t++ % 90) return;
        const id = Object.keys(g.state.rats).find(out);
        if (id) g.hover(id);
      },
    );
    g.run(4);
    g.mark('PICK UP ' + who);
    g.player.setTool('hand');
    g.until(() => out(who), 30);
    g.click(who);
    g.press(/^Pick up/);
    g.until(() => !g.busy, 15);
    g.run(1.5);
    g.mark('TO THE BED');
    g.press('Step back');
    g.run(1);
    g.go([-0.9, 0.5, -0.5], 0.75);
    g.run(0.5);
    g.press(/on the bed/);
    g.until(() => !g.busy, 8);
    g.run(2);
  });
  // The whole of it as the player saw it, and the lifting from close by.
  await strip('all', { every: 60, cols: 6, w: 320 });
  const n = await ev(() => g.rec.frames.findIndex(f => f.holding));
  await strip('lift', { from: n - 40, to: n + 100, every: 7, view: 'left', az: 60, el: 25, dist: 0.42, wire: false, cols: 5 });
};
