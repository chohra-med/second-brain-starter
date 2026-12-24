# The kit

`js/easy.js` holds one function, `object({...})`. It returns the `mount` that the page calls. `js/kit.js` holds the parts.

## object({...})

| Key | What |
|---|---|
| `name`, `label` | short id; one sentence for people who cannot see the picture |
| `view` | `at` [x, y, z] the middle of the picture; `size` [width, height] it must show; `yaw` turn; `pitch` camera height; `turn` how far a drag may turn it; `shadow` size of the shadow area |
| `floor` | `nx`, `nz` squares; `x`, `z` middle; `y` height of the tops; `s` size of a square; `gap` "column,row" squares to leave out; or `false` |
| `robot` | `x`, `z`, `turn`, `size`; or `false` |
| `build(k)` | makes the thing, returns what it can do |

`k` gives you:

| Name | Use |
|---|---|
| `scene`, `stage` | add groups to `scene`; `stage.blob(w, d, x, z, strength)` is a soft shadow on the floor |
| `touch(part, 'id')` | this part can be pressed |
| `say('text', seconds)` | speech bubble of the robot |
| `line('Bold.', 'Rest.')` | the status line under the buttons |
| `after(seconds, fn)`, `cancel()` | timers on the object's own clock |
| `wave(x, z, amp)` | a wave through the floor, the robot hops when it arrives |
| `bot` | `mood('open' 'happy' 'shock' 'sad' 'busy' 'sly', lookX, lookY)`, `reach('L', x, y, z)`, `rest()`, `hop.v = 4`, `lean.to`, `bow.to`, `hy.to` (turn the head), `x.to`, `z.to` (walk) |
| `sound` | `tick clunk slam no yes whoosh flutter note(i)`; silent until the visitor turns it on |
| `still()` | true for people who asked for less motion |

For people who asked for less motion the second argument of `frame(dt, t)` stands still at 0: hang everything that swings, breathes or blinks on `t`, and `check.py` finds nothing that moves.

`build` returns: `acts` (every name works from a page button, a tap and a film), `tap` { id: 'act' or 'act:value' or function }, `frame(dt, t)`, `first()` (the pose of the first picture), `solid(x, z)` (squares that stay still), `state()`, and if needed `theme(dark)`, `hover(id)`. The page also gets `line`, `tone` and `runs` (how often a visitor did something) with every state.

## Parts from kit.js

| Shape | Call |
|---|---|
| box with round edges | `box(w, h, d, radius)` |
| cylinder, capsule, turned profile | `cyl(r, h)`, `capsule(r, length)`, `lathe([[r, y], ...])` |
| flat shape with thickness | `plate(rrect(w, h, r), depth, bevel)`, `plate(roundedPoly(points, r), ...)` |
| side profile pulled sideways | `profile([[z, y], ...], width, r, bevel)` |
| raised letters | `letters('OPEN', height, depth, bevel)` |
| something drawn: screen, label, paper | `screen(w, h, (x, w, h, ...values) => {...})`, then `.draw(...values)` |
| put it in the scene | `mesh(shape, M.bone, group, x, y, z)` |
| many copies | `THREE.InstancedMesh` (see `examples/brain.js`) |
| join still parts | `bake(group)` |

Materials: `M.bone white ink rubber black steel glass grey lime red blue sky navy violet`. A colour that has to light up: `glow(C.lime, 1)`.

Motion: `new Spring(start, stiffness, damping)`. Set `.to`, give a push with `.v`, call `.step(dt)` in every frame. Nothing starts or stops dead.

## Worth copying from the examples

| Part | Where |
|---|---|
| a lid that falls, bounces once and slams | `examples/button.js`, "guard" |
| keys that go down, pass, fail and wait | `examples/button.js`, "keys" |
| a belt with stations and small robots, a ticket that travels | `examples/house.js` |
| 3,100 parts that fall and find their place again | `examples/brain.js` |
| paper bits when it is really done | `examples/button.js`, "bits" |

The examples were written before `easy.js` and call `createStage`, `makeFloor` and `makeBot` themselves. The page treats them the same: every object returns `stage`, `act(name, value)`, `setTheme`, `state()` and `share()`.
