# Tavrn: to do

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

What is still to build, in order. A built item leaves this list, and the rules it adds go in
[PLAN.md](PLAN.md). Start one with `/feature` and its number. A new item takes the next free
number: 141.

## At the table

**138. Tokens above door icons.** A token walking through a door goes under the door's icon, on every screen.
In `map/render.ts` the icons come last, on purpose, as they must show over the fog of war. So they cannot just
move before the tokens: the token goes on top and the icon stays over the fog. A door must stay as easy to open
and close as now, also while a token stands on it.

**139. Players see each other's HP and AC.** A switch in the table settings, off by default as not knowing is
more immersive. On, every player sees the HP bar and AC of the other players under their tokens, as they see
their own. Monsters stay as they are, only how hurt they look. While it is off the server keeps sending no
numbers of others. It changes the rule under Health and stats in [PLAN.md](PLAN.md).

## Pages

**136. Fill the roadmap.** `ROADMAP.md` is empty, so its public page has nothing to show. It gets what is planned
next, in plain words for the people who play, without dates or promises. What goes on it is agreed with the
user first.

**140. The trailer in the app.** Someone new sees what Tavrn is before signing in: the trailer on the home page,
as a still picture with a play button. Nothing of the video loads before that press, and it never plays by
itself, as it has sound. The page plays it from the user's YouTube: https://youtu.be/pbomM-Dzvwo. The still picture
is `tavrn-thumbnail-tavern.jpg`, beside the finished video, `tavrn-trailer-v12-tavern.mp4`, in
`Videos/tavrn-trailer-2` on the owner's laptop.
