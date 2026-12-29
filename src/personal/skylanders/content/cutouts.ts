import type { Skylander } from '../types';

import { normal, ownedVersions, plainCount, versionPictures, type Version } from './variants';

/**
 * Pictures with nothing behind the figure, so it can stand on the stage. The wiki has them for most
 * figures but does not say which, so they were picked out by hand once: no new toys are made. By
 * wiki title, with "Series 2" after the name and "Lightcore" before it.
 */
const cutouts: Record<string, string> = {
    'Air Strike': 'c/c8/Air_Strike_Transparent.png',
    Astroblast: '5/5e/Astroblast.png',
    'Bad Juju (character)': '5/5f/PNG_Bad_Juju.png',
    Bash: 'b/b2/Bash_Transparent_Render.png',
    'Bash Series 2': '0/01/Bash_Series_2_Transparent_Render.png',
    'Bat Spin': 'c/cf/Skylanders_Bat_Spin_Character.png',
    'Big Bubble Pop Fizz': '3/33/Big_Bubble_Pop_Fizz.png',
    Blackout: '1/17/Blackout_MainImage.png',
    Blades: 'f/fa/Blades_Transparent.png',
    'Blast Zone': '5/5c/Blast_Zone_Transparent_Render.png',
    'Blaster-Tron (character)': 'd/d3/PNG_Blaster-Tron.png',
    Blastermind: '2/2b/Blastermind_Transparent_Render.png',
    'Bone Bash Roller Brawl': 'b/b6/Transparent_Bone_Bash_Roller_Brawl.png',
    'Boom Bloom': '2/2e/Boom_Bloom_Transparent.png',
    'Boom Jet': '2/20/Boom_Jet_Transparent_Render.png',
    Boomer: '8/84/Boomer_Transparent_Render.png',
    Bop: 'b/b5/Bop_Transparent_Render.png',
    Bouncer: '7/76/Bouncer_Transparent_Render.png',
    Breeze: '8/88/Breeze_Transparent_Render.png',
    'Builda Grilla Drilla': 'd/d8/Builda_Grilla_Drilla_Transparent.png',
    Bushwhack: '1/14/Bushwhack_Transparent_Render.png',
    'Buttered Pop Thorn': 'a/a3/Buttered_Pop_Thorn_Transparent.png',
    Camo: '7/7f/Camo_Transparent_Render.png',
    'Candy-Coated Chopscotch': 'e/e8/Candy-Coated_Chopscotch.png',
    'Chompy Mage': 'a/a0/Chompy_Mage_Transparent.png',
    'Chop Chop': '5/5b/Chop_Chop_Transparent_Render.png',
    'Chop Chop Series 2': 'f/fb/Chop_Chop_Series_2_Transparent_Render.png',
    Chopper: 'a/a6/Chopper.png',
    Chopscotch: 'd/d4/Chopscotch_ofical_art.png',
    Crusher: 'c/c2/Crusher_Transparent_Render.png',
    Cynder: 'a/a8/Cynder_Transparent_Render.png',
    'Cynder Series 2': '8/82/Cynder_Series_2_Transparent_Render.png',
    'Dark Blast Zone': '5/5f/Transparent_Dark_Blast_Zone.png',
    'Dark Food Fight': '8/80/Dark_Food_Fight.png',
    'Dark Golden Queen': 'c/c8/Transparent_Dark_Golden_Queen.png',
    'Dark Hammer Slam Bowser': 'a/a1/Dark_Hammer_Slam_Bowser.png',
    'Dark King Pen': '4/41/Transparent_Dark_King_Pen.png',
    'Dark Slobber Tooth': 'c/c9/Transparent_Dark_Slobber_Tooth.png',
    'Dark Snap Shot': '0/04/Dark_Snap_Shot.png',
    'Dark Spitfire': '3/32/Transparent_Dark_Spitfire.png',
    'Dark Spyro': '2/2e/Dark_Spyro_Transparent_Render.png',
    'Dark Stealth Elf': 'a/aa/Dark_Stealth_Elf_Transparent_Render.png',
    'Dark Super Shot Stealth Elf': '8/89/Transparent_Dark_Super_Shot_Stealth_Elf.png',
    'Dark Wash Buckler': '0/0e/PNG_Dark_Wash_Buckler.png',
    'Dark Wildfire': '8/89/Dark_Wildfire.png',
    'Dark Wolfgang': 'c/cb/Dark_Wolfgang.png',
    'Deep Dive Gill Grunt': '5/59/PNG_Deep_Dive_Gill_Grunt.png',
    'Dino-Rang': '0/04/Dino-Rang_Transparent_Render.png',
    'Doom Stone': '2/2e/DoomStone_main.png',
    'Double Dare Trigger Happy': '5/53/PNG_Double_Dare_Trigger_Happy.png',
    'Double Trouble': 'f/f1/Double_Trouble_Transparent_Render.png',
    'Double Trouble Series 2': 'f/f7/Double_Trouble_Series_2_Transparent_Render.png',
    'Dr. Krankcase': '0/09/Dr._Krankcase_Transparent.png',
    "Dragon's Peak": 'd/d3/Dragon%27s_Peak_Figure.png',
    'Drill Sergeant': 'b/b1/Drill_Sergeant_Transparent_Render.png',
    'Drill Sergeant Series 2': '1/19/Drill_Sergeant_Series_2_Transparent_Render.png',
    Drobot: 'f/f7/Drobot_New_Transparent_Render.png',
    'Drobot Series 2': '8/89/Drobot_Series_2_Transparent_Render.png',
    'Egg Bomber Air Strike': '5/58/Egg_Bomber_Air_Strike.png',
    'Eggcited Thrillipede': '8/83/PNG_Eggcited_Thrillipede.png',
    'Eggsellent Weeruptor': '6/6a/Eggsellent_Weeruptor.png',
    'Elite Chop Chop': '6/6c/Elite_Chop_Chop_Transparent_Render.png',
    'Elite Whirlwind': 'c/c8/Elite_Whirlwind_Promo.png',
    'Enchanted Hoot Loop': 'd/da/PNG_Enchanted_Hoot_Loop.png',
    'Enchanted Star Strike': '0/01/Enchanted_Star_Strike.png',
    Enigma: 'b/b4/Enigma_Transparent_Render.png',
    Eruptor: '0/08/Eruptor_Transparent_Render.png',
    'Eruptor Series 2': '9/95/Eruptor_Series_2_Transparent_Render.png',
    'Eye-Brawl': 'c/c0/Eye-Brawl_Transparent_Render.png',
    Fiesta: 'c/c3/Transparent_Fiesta.png',
    'Fire Kraken': '5/5d/Fire_Kraken_Transparent_Render.png',
    Flameslinger: 'c/ce/Flameslinger_Transparent_Render.png',
    'Flameslinger Series 2': '8/8c/Flameslinger_Series_2_Transparent_Render.png',
    Flashwing: 'a/a1/Flashwing_main.png',
    'Food Fight': '1/13/Food-fight.png',
    'Free Ranger': '3/3c/Free_Ranger_Transparent_Render.png',
    'Frightful Fiesta': '4/49/Frightful_Fiesta.png',
    Gearshift: '1/1d/Gearshift_Transparent_Render.png',
    'Ghost Roaster': 'a/a3/Ghost_Roaster_Transparent_Render.png',
    'Gill Grunt': '1/18/Gill_Grunt_Transparent_Render.png',
    'Gill Grunt Series 2': '5/5b/Gill_Grunt_S2_Transparent_Render.png',
    'Gill Runt': '4/4e/Gill_Runt_Transparent_Render.png',
    'Gnarly Barkley': '0/05/Gnarly_Barkley.png',
    'Golden Queen': '2/2a/Golden_Queen_Transparent.png',
    'Granite Crusher': '7/72/Transparent_granite_crusher.png',
    'Grave Clobber (character)': '5/58/PNG_Grave_Clobber.png',
    'Grilla Drilla': '9/92/Grilla_drilla_Transparent_Render.png',
    Gusto: 'e/ea/Gusto_Transparent_Render.png',
    "Hallows' Eve Hex": 'b/b3/Hallows_Eve_Hex_Promo.png',
    'Hammer Slam Bowser': '6/6e/Hammer_Slam_Bowser.png',
    'Hard-Boiled Flare Wolf': '7/78/Hard-Boiled_Flare_Wolf.png',
    'Head Rush': '8/83/Head_Rush_Transparent_Render.png',
    Hex: '2/27/Hex_Transparent_Render.png',
    'Hex Series 2': '2/2a/Hex_Series_2_Transparent_Render.png',
    'High Volt': '9/95/High_Volt.png',
    Hijinx: 'b/bd/Hijinx_Transparent_Render.png',
    'Hood Sickle (character)': '3/37/PNG_Hood_sickle.png',
    'Hoot Loop': '8/8b/Hoot_Loop_Transparent_Render.png',
    'Hot Head': '0/0a/Hot_Head_Transparent_Render.png',
    'Hurricane Jet-Vac': '1/10/Hurricane_Jet-Vac.png',
    Ignitor: 'a/a3/Ignitor_Transparent_Render.png',
    'Ignitor Series 2': '4/48/Ignitor_Series_2_Transparent_Render.png',
    'Jade Fire Kraken': 'f/fe/PNG_Jade_Fire_Kraken.png',
    'Jade Flashwing': '2/21/PNG_Jade_Flashwing.png',
    'Jawbreaker (character)': 'c/c2/Jawbreaker_Transparent_Render.png',
    'Jingle Bell Chompy Mage': '0/04/Jingle_Bell_Chompy_Mage.png',
    'Jolly Bumble Blast': 'd/d1/PNG_Jolly_Bumble_Blast.png',
    'Ka-Boom': 'd/da/Ka-Boom_Transparent_Render.png',
    'Kaos (Sensei)': '7/71/Kaos_art.png',
    'Kaos Trophy': 'e/e2/Kaos_Trophy.png',
    'Kickoff Countdown': '9/90/PNG_Kickoff_Countdown.png',
    'King Cobra Cadabra': '3/33/Transparent_King_Cobra_Cadabra.png',
    'King Pen': '8/81/King_pen_Official_Art.png',
    'Knight Light': 'c/c7/Knight_Light_Transparent_Render.png',
    'Knight Mare': '5/59/Knight_Mare_Transparent_Render.png',
    'Krypt King': '0/04/Krypt_King_Transparent_Render.png',
    'Lava Lance Eruptor': 'd/da/Lava_Lance_Eruptor_Transparent.png',
    'Legendary Astroblast': '3/39/Transparent_Legendary_Astroblast.png',
    'Legendary Bash': '6/66/Legendary_Bash_Transparent_Render.png',
    'Legendary Blades': 'd/d5/Legendary_Blades_Transparent_Render.png',
    'Legendary Bone Bash Roller Brawl': '2/22/Transparent_Legendary_Bone_Bash_Roller_Brawl.png',
    'Legendary Bouncer': 'f/f4/Transparent_Legendary_Bouncer.png',
    'Legendary Bushwhack': '4/45/Transparent_Legendary_Bushwhack.png',
    'Legendary Chill': 'a/af/Transparent_Legendary_Chill.png',
    'Legendary Chop Chop': '8/87/Legendary_Chop_Chop_Transparent_Render.png',
    'Legendary Grim Creeper': '3/33/Transparent_Legendary_Grim_Creeper.png',
    'Legendary Hurricane Jet-Vac': '4/4a/Transparent_Legendary_Hurricane_Jet-Vac.png',
    'Legendary Ignitor': '4/42/Legendary_Ignitor_Transparent_Render.png',
    'Legendary Jawbreaker': '3/3d/Legendary_Jawbreaker.png',
    'Legendary Jet-Vac': '2/28/Transparent_Legendary_Jet-Vac.png',
    'Legendary Night Shift': 'a/a9/Legendary_Night_Shift.png',
    'Legendary Pit Boss': '4/42/Transparent_Legendary_Pit_Boss.png',
    'Legendary Slam Bam': '0/08/Legendary_Slam_Bam_Transparent_Render.png',
    'Legendary Spyro': 'c/c6/Legendary_Spyro_Transparent_Render.png',
    'Legendary Stealth Elf': '4/47/Legendary_Stealth_Elf_Transparent_Render.png',
    'Legendary Tri-Tip': 'a/aa/Transparent_Legendary_Tri-Tip.png',
    'Legendary Trigger Happy': '6/68/Legendary_Trigger_Happy_Transparent_Render.png',
    'Legendary Zoo Lou': '4/41/Transparent_Legendary_Zoo_Lou.png',
    'Lightcore Chill': 'a/af/LightCore_Chill_Promo.png',
    'Lightcore Drobot': 'b/bd/Lightcore_Drobot_Transparent_Render.png',
    'Lightcore Eruptor': '6/66/Lightcore_Eruptor_Transparent_Render.png',
    'Lightcore Hex': '2/23/LightCore_Hex_Transparent_Render.png',
    'Lightcore Prism Break': '0/09/Lightcore_Prism_Break_Transparent_Render.png',
    'Lightcore Shroomboom': 'a/aa/Lightcore_Shroomboom_Transparent_Render.png',
    'Lightcore Warnado': 'c/c2/Lightcore_Warnado_Transparent_Render.png',
    'Lightcore Wham-Shell': '5/50/LightCore_Wham-Shell_Transparent_Render.png',
    'Lightning Rod': '5/54/Lightning_Rod_Transparent_Render.png',
    'Lightning Rod Series 2': '3/39/Lightning_Rod_Series_2_Transparent_Render.png',
    'Lob-Star': '3/36/Lob-Star_Transparent_Render.png',
    'Love Potion Pop Fizz': '0/0d/Love_Potion_Pop_Fizz.png',
    'Magna Charge': '3/34/Magna_Charge_Transparent_Render.png',
    'Missile-Tow Dive-Clops': 'd/de/Missile-Tow_Dive-Clops.png',
    'Molten Hot Dog': '0/0a/Molten_Hot_Dog.png',
    'Mystic Star Strike': '9/99/Mystic_Star_Strike_Transparent.png',
    'Mystical Bad Juju': 'b/b5/Mystical_Bad_Juju.png',
    'Mystical Tae Kwon Crow': '1/16/PNG_Mystical_Tae_Kwon_Crow.png',
    'Night Shift': 'e/e3/Night_Shift_Transparent_Render.png',
    Nightfall: '6/67/PNG_Nightfall.png',
    Ninjini: 'a/a1/Ninjini_Transparent_Render_.png',
    'Nitro Freeze Blade': 'f/f7/PNG_Nitro_Freeze_Blade.png',
    'Nitro Head Rush': '5/59/Nitro_Head_Rush.png',
    'Nitro Krypt King': 'e/e3/Nitro_Krypt_King.png',
    'Nitro Magna Charge': 'b/b7/PNG_Nitro_Magna_Charge.png',
    'Pain-Yatta (character)': '9/95/Painyatta_Transparent.png',
    'Polar Whirlwind': '0/03/Polar_Whirlwind_Transparent_Render.png',
    'Pop Fizz': '3/3d/Pop_Fizz_Transparent_Render.png',
    'Pop Thorn': '0/02/S1_Pop_Thorn_Transparent.png',
    'Power Blue Splat': '6/66/Power_Blue_Splat.png',
    'Power Blue Trigger Happy': 'e/ef/Power_Blue_Trigger_Happy.png',
    'Prism Break': '6/62/Prism_Break_Transparent_Render.png',
    'Prism Break Series 2': '9/93/Prism_Break_Series_2_Transparent_Render.png',
    'Punch Pop Fizz': '2/24/Punch_Pop_Fizz_Transparent.png',
    'Punk Shock': '9/94/Punk-shock.png',
    'Quickdraw Rattle Shake': '6/66/Transparent_Quickdraw_Rattle_Shake.png',
    'Rocky Egg Roll': 'f/fe/Rocky_Egg_Roll_Transparent.png',
    'Roller Brawl': 'c/c7/Roller_Brawl_Transparent_Render.png',
    'Royal Double Trouble': 'f/fe/Royal_Double_Trouble_Transparent_Render.png',
    'Scarlet Ninjini': 'b/b5/PNG_Scarlet_Ninjini.png',
    Scratch: 'f/ff/Scratch_Transparent_Render.png',
    'Shark Shooter Terrafin': '1/1f/Transparent_Shark_Shooter_Terrafin.png',
    'Short Cut': 'd/de/Short_Cut_Transparent_Render.png',
    Shroomboom: '5/52/Shroomboom_Transparent_Render.png',
    'Slam Bam': '9/95/Slam_Bam_Transparent_Render.png',
    'Slam Bam Series 2': '6/6a/Slam_Bam_Series_2_Transparent_Render.png',
    'Slobber Tooth': '7/7f/Slobber_Tooth_Transparent_Render.png',
    'Smash Hit': 'd/df/Transparent_Smash_Hit.png',
    'Snap Shot': '3/3a/Snap_Shot_Transparent_Render.png',
    'Solar Flare Aurora': 'd/d1/PNG_Solar_Flare_Aurora.png',
    'Sonic Boom': '0/0f/Sonic_Boom_Transparent_Render.png',
    'Sonic Boom Series 2': '2/27/Sonic_Boom_Series_2_Transparent_Render.png',
    Splat: '6/65/PNG_Splat.png',
    Spotlight: '9/9c/Spotlight_MainImage.png',
    'Springtime Trigger Happy': '0/02/Springtime_Trigger_Happy_Transparent_Render.png',
    Spry: 'e/eb/Spry_Transparent_Render.png',
    Spyro: '1/1a/Spyro_Transparent_Render.png',
    'Spyro Series 2': '8/82/Spyro_Series_2_Transparent_Render.png',
    'Stealth Elf': '8/80/Stealth_Elf_Transparent_Render.png',
    'Stealth Elf Series 2': '1/19/Stealth_Elf_Series_2_Transparent_Render.png',
    'Steel Plated Hood Sickle': 'a/aa/Steel_Plated_Hood_Sickle.png',
    'Steel Plated Smash Hit': '0/0b/Steel_Plated_Smash_Hit.png',
    Stormblade: '1/14/Stormblade.png',
    'Stump Smash': '2/28/Stump_Smash_Transparent_Render.png',
    'Stump Smash Series 2': '1/17/Stump_Smash_Series_2_Transparent_Render.png',
    Sunburn: '9/96/Sunburn_Transparent_Render.png',
    'Sundae Slobber Tooth': '1/18/Sundae_Slobber_Tooth_Transparent.png',
    Swarm: 'c/c3/Swarm_Transparent_Render.png',
    Terrabite: '3/36/Terrabite_Transparent_Render.png',
    Terrafin: '1/15/Terrafin_Transparent_Render.png',
    'Terrafin Series 2': 'c/c3/Terrafin_Series_2_Transparent_Render.png',
    Thrillipede: 'b/b8/Thrillipede.png',
    Thumpback: '5/52/Thumpback_Transparent_Render.png',
    Thunderbolt: 'a/a4/Thunderbolt_Transparent_Render.png',
    Torch: 'b/b2/Torch.png',
    'Tower of Time': '1/1e/Tower_of_Time_Figure.png',
    'Trap Shadow': 'f/f3/Trap_Shadow_Transparent_Render.png',
    'Tree Rex': 'f/fd/Tree_Rex_Transparent_Render.png',
    'Trigger Happy': 'f/f0/Trigger_Happy_Transparent_Render.png',
    'Trigger Happy Series 2': '3/32/Trigger_Happy_Series_2_Transparent_Render.png',
    'Trigger Snappy': '4/45/Trigger_Snappy_Transparent_Render.png',
    'Tuff Luck': '9/9e/Tuff_Luck_Transparent_Render.png',
    'Turbo Charge Donkey Kong': '6/66/Turbo_Charge_Donkey_Kong.png',
    'Volcanic Eruptor': '0/04/Volcanic_Eruptor_Transparent_Render.png',
    Voodood: '4/48/Voodood_Transparent_Render.png',
    Wallop: 'd/d8/Wallop_Transparent_Render.png',
    Warnado: 'f/fd/Warnado_Transparent_Render.png',
    'Wash Buckler': '5/52/Wash_Buckler_Transparent_Render.png',
    Weeruptor: '1/12/Weeruptor_Transparent_Render.png',
    'Wham-Shell': '3/3c/Wham_Shell_Transparent_Render.png',
    Whirlwind: '1/11/Whirlwind_Transparent_Render.png',
    'Whirlwind Series 2': 'f/f0/Whirlwind_Series_2_Transparent_Render.png',
    'Whisper Elf': '9/9a/Whisper_Elf_Transparent_Render.png',
    Wildfire: '5/5b/Wildfire_Transparent_Render.png',
    'Wind-Up': '7/7e/Wind-Up_Transparent_Render.png',
    'Winterfest Lob-Star': '5/53/Winterfest_Lob-Star.png',
    'Wrecking Ball': '0/0b/Wrecking_Ball_Transparent_Render.png',
    'Wrecking Ball Series 2': 'a/ab/Wrecking_Ball_Series_2_Transparent_Render.png',
    Zap: 'c/c7/Zap_Transparent_Render.png',
    'Zap Series 2': 'd/d4/Zap_Series_2_Transparent_Render.png',
    'Zoo Lou': 'e/ee/Zoo_Lou_Transparent_Render.png',
    Zook: '4/44/Zook_Transparent_Render.png',
    'Zook Series 2': '0/00/Zook_Series_2_Transparent_Render.png',
};

/** A picture on the wiki from its path, at most this many pixels wide. */
export function wikiImage(path: string, width: number): string
{
    return `https://static.wikia.nocookie.net/skylanders/images/${path}/revision/latest/scale-to-width-down/${width}`;
}

/** One version of a figure as the stage shows it. */
export interface Look
{
    id: string;
    /** The version's name, like "Legendary". */
    name: string;
    color: string;
    /** The normal picture, with its background. */
    src: string;
    /** The path for wikiImage, when there is one without a background. */
    cutout?: string;
}

/** The path for wikiImage of a figure by its wiki title. */
export const cutoutOf = (title: string) => cutouts[title];

function cutoutTitle(item: Skylander, version: Pick<Version, 'name' | 'page' | 'title'> & { id: string }): string
{
    if (version.id === normal.id)
        return item.title;

    if (version.title)
        return version.title;

    if (version.id === 'series2')
        return `${item.name} Series 2`;

    return `${version.page ?? version.name} ${item.name}`;
}

/**
 * A look for each version owned. Versions without any picture are left out rather than shown as the
 * plain one, but there is always one look.
 */
export function ownedLooks(item: Skylander): Look[]
{
    const plain = plainCount(item.count, item.variants) > 0;
    const looks = versionPictures(item, ownedVersions(item))
        .map((version) => ({ ...version, cutout: cutouts[cutoutTitle(item, version)] }))
        .filter((look) => (look.src || look.cutout) && (plain || look.id !== normal.id));

    return looks.length > 0 ? looks : [{ ...normal, src: item.image, cutout: cutouts[item.title] }];
}
