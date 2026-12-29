# The portfolio: to do

What is still to build: first what needs to happen, in order, then what is for later. A built item leaves this list.
Start one with `/feature portfolio` and its number. A new item takes the next free number: 14.

## Needs to happen

**1. A picture on every shared link.** A project's page shares its `cardImage`, which for Vintecc and the component
engine is a `cover.svg`. LinkedIn, Discord and most others are known to skip an SVG, so those links probably show
no picture. Give the two a WebP, PNG or JPG for sharing and keep the SVG on the site. `LinkPreview.tsx` also says
every picture is 1200 by 630, which the cards are not. Try a link on the live site before and after.

**4. See at a glance what a project is.** The text is fine, but people want to see first and read after. The home
page's cards and the top of a project say it with a picture and a line, and the rest of the text comes under that.

**5. More to click through.** Exploring the projects feels more interactive: how you go through the cards, open one and
move on to the next. Still to decide what that is, so start with two or three ideas to choose from.

**6. More work to show.** A short demo for Vintecc instead of only its cover, and the VR work: Triangle Factory and
Forklift Simulator. Twannes gives the footage and the facts, like the role, the dates and what may be shown in
public. Each can be done by itself.

**7. A better CV file.** Some programs that read a CV get scrambled text out of the PDF, like "V cc inte" for Vintecc,
and hiring software may do the same. It also has a typo, "Intership", is 1.8 MB for one page, and calls Twannes a
Game Systems Programmer where the site says Engineer. Twannes exports a new one, and decides if his phone number
should stay on a public site. Check it by copying all text out of the new file.

**12. A clip for Broth Brawlers.** It is the only project that starts a whole YouTube player by itself. Give it a short
silent MP4 like the others, from footage Twannes has, and YouTube only loads after a press.

## Roadmap, not yet

**13. React Router 7.** `npm audit` reports version 6, and only 7 has the fixes. The portfolio does not use it in a way
those problems reach, so it can wait. `vite-react-ssg` 0.9.3 still asks for 6: look again when a newer one is out. It
touches every page, Tavrn and Skylanders too.
