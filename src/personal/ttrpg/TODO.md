# Tavrn: to do

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

What is still to build, in order. A built item leaves this list, and the rules it adds go in
[PLAN.md](PLAN.md). Start one with `/feature` and its number. A new item takes the next free
number: 127.

## The editor on a phone

A GM can do everything on a phone, preparing and playing, with no tool left out. The laptop keeps
working as it does. In this order, one session each.

**123. The layout.** Every tool, panel and the map list in reach of a thumb, in Edit, at 375px wide and on
its side. The map list is now hidden under 640px, so a phone cannot switch or add maps. Reuse what a
player's phone has, like `TabBar`.

**124. Touch for what needs a mouse or a key.** A token's and a prop's menu is a right click, while a long
press is a ping. Dragging from the tray and the libraries uses the browser's own drag, to try on a real
phone. Free drag and no snapping are Alt, picking more is Shift, and cancelling and removing are Esc and
Del. Each gets a touch way, and the gestures list in `components/Settings.tsx` names them.

**125. Precise tools with a finger.** Walls, round walls, doors, mist, props, notes and lining up the grid,
where the finger hides the spot it sets. Panning and zooming halfway a wall keeps the chain.

**126. The GM view.** The dock, its Table drawer, initiative, hits, fog and the tray on a phone, without
covering the map, and quick enough to run a fight one-handed.
