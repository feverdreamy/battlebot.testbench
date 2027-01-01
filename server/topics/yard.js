// The page of the manual about building large. server/manual.js finds it by itself; yard: true keeps it out of the workshop.
export const topic = 'yard';
export const title = 'building as large as a car: the hall, machines to take apart, steel, oil, engines';
export const yard = true;
export const text = `BUILDING IN THE YARD
You build in a hall with two bays, 25 m apart: one is yours. Its store has what large machines are made of, new and second hand, and whole machines stand there to be taken apart.

SIZE CHANGES THE SUMS. Twice as long is four times as strong and eight times as heavy. A small robot that is hit flies away; a machine of a tonne stays where it is, and the metal takes all of it: 1,000 kg at 5 m/s is 12.5 kJ. So decide what may fold (sheet, tube, something in front that costs little) and what never may: axles, the frame between them, the link, hoses and cables.
Weight that stands well is worth something here, and speed takes room. What a push can do at most is still grip x weight.

FRAMES ARE MADE OF SECTIONS, NOT OF PLATES. Square tube 80 x 80 x 5 weighs 11.4 kg a metre and folds at 12 kN·m. A strip of plate of the same weight and width folds at 1.5. Close the frame to a box or brace it with triangles, weld all round where tubes meet, and let every load run into a section and not into the middle of a sheet. Plate goes where something is bolted down or has to be kept out.
Bolts go up to M30, shafts to 100 mm. Bending in a shaft grows with the distance between the load and the bearing: keep that short.

MACHINES TO TAKE APART. catalogue {"donor": "all"} says which stand in the hall, catalogue {"donor": "<id>"} what is in one: every part, what has to come off before it, what it weighs and how worn it is. take {"donor": "<id>", "keep": ["<part>", …]} takes it apart. What you keep comes to your bay standing as it stood in the machine; move it, and bolt it to something of yours. The rest goes to scrap and pays for a part of it. Whole is cheaper as soon as you want more than a few things from it.

FIND THINGS BY WHAT THEY DO: search for "push", "turn slowly", "lift", "cover a wheel", not for the name of a vehicle. Nothing says that a part has to do again what it did before.
WHAT GOES ON WHAT. Large parts have named faces: flanges, splines, bores, pins, screwed ends of hoses. catalogue {"fits": "<part>.<face>"} lists what goes on, and what goes on with an adapter: fabricate {"make": "adapter", "a": "<key of one face>", "b": "<key of the other>", "length": …} turns it from one piece of steel. The inspector names every face that should be on something and is not.

CURRENT. 48 V at 600 A are 29 kW. That goes through 35mm2 or 70mm2 cable with pressed lugs, over a link where a hand reaches it, never through a plug.
OIL pushes slowly and as hard as you like. It goes round: tank, pump, valve, ram or oil motor, valve, tank. The pump has to be turned by something. Litres a minute are speed, bar comes from the load: force in N = bar x mm2 / 10, power in kW = l/min x bar / 600. 50 mm at 200 bar push 39 kN, and whatever holds the other end of the ram gets the same. A hose that is cut empties the system on the floor.
ENGINES give more for their weight than batteries, and need company: fuel from a tank, water through a radiator and back, an exhaust, a starter with a 12 V battery, a throttle signal. They stall when they are held, so a clutch belongs between one and anything that can stand still. Hot, thirsty and full of hoses: put it where nobody gets at it.
TYRES with air grip better and soften the ground, until a tooth finds them. Solid ones roll on with lumps missing. A track holds on where a wheel spins, and is off as soon as its frame is bent.

THE LAMP. Every machine over 250 kg carries a rotating lamp that can be seen, on while it is live.

Make it look built: things that stand where somebody can reach them, cables and hoses clipped along the frame, guards over what turns, one or two colours, and the marks its parts brought with them.`;
