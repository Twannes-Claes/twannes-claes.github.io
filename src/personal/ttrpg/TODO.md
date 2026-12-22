# Tavrn: to do

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

What is still to build, in order. A built item leaves this list, and the rules it adds go in
[PLAN.md](PLAN.md). Start one with `/feature` and its number. A new item takes the next free
number: 113.

## Before prod

**109. Companions in initiative and the hit log.** A companion has no turn of its own and hits as its
owner, so the log says the player hit the enemy when it was their companion. Give companions a place
in initiative: the player's own roll fills in for their companion too, and can still be changed for
the companion alone. Let the player say which of their tokens attacks, so the hit log names the
companion. This changes "not in initiative" under Summons and companions in PLAN.md.

**110. Music that stops for good.** Now and then the music panel says "The music stopped working." and
Try again does nothing. That is `Failsafe` catching a crash in `MusicPanel` or `YouTube`, which comes
back on every retry, so its cause outlives the panel. A hot reload on dev is the first suspect, not
proven: find the real error, also try a long session on the built site, and make Try again work.

**111. Joining again after Continue.** Today everyone is back at the table the moment the GM continues,
also who is not there that evening. Instead Continue lets nobody back in by itself: every player
gives the password again, checked on the server, then picks up their own character. Continue also
offers the GM a new password, with the old one kept unless they change it, for a table with another
group. Until a player joins, their token and companions are off the map and out of the turn order,
and nobody sees through them. Joining puts them back where they stood, with their HP, conditions and
place in a fight. Close the table still keeps everything.

**112. No old effects on joining.** Joining or rejoining sometimes plays an old heal. The server keeps
the last hit, ping and spell, and `MapCanvas` takes one for new when it comes after an empty answer,
which a phone still joining may get first. So attacks, deaths, pings and spells can do it too. Only
play what is really new, one rule for all three, that holds when a phone's clock is off. Check the
buzz, "Your turn", the fight banner, dice and chat for the same, on joining, a reload, a phone
waking up and Continue.

**104. A full speed check.** Before going live, measure the whole app on a phone and a laptop:
loading, the menus, panels and the map at a table. Tavrn feels heavier than Modern, so find what in
its look costs most and make it cheaper without changing how it looks. The paper and its edges
are already images. Last before the clean database.

**51. A clean database.** Before the first prod deploy, go through every table and file on dev
and decide what moves over: no test sessions, test players, demo uploads, old feedback, expired
sign-ins or files nothing points at. Prod starts with only what a real table needs.
