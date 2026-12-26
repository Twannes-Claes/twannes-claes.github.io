/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as access from "../access.js";
import type * as auth from "../auth.js";
import type * as characters from "../characters.js";
import type * as chat from "../chat.js";
import type * as copies from "../copies.js";
import type * as crons from "../crons.js";
import type * as dice from "../dice.js";
import type * as feedback from "../feedback.js";
import type * as files from "../files.js";
import type * as hitLog from "../hitLog.js";
import type * as hosts from "../hosts.js";
import type * as http from "../http.js";
import type * as limits from "../limits.js";
import type * as loot from "../loot.js";
import type * as music from "../music.js";
import type * as notes from "../notes.js";
import type * as passing from "../passing.js";
import type * as pictures from "../pictures.js";
import type * as play from "../play.js";
import type * as presets from "../presets.js";
import type * as sessions from "../sessions.js";
import type * as sight from "../sight.js";
import type * as sounds from "../sounds.js";
import type * as summons from "../summons.js";
import type * as table from "../table.js";
import type * as usage from "../usage.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  access: typeof access;
  auth: typeof auth;
  characters: typeof characters;
  chat: typeof chat;
  copies: typeof copies;
  crons: typeof crons;
  dice: typeof dice;
  feedback: typeof feedback;
  files: typeof files;
  hitLog: typeof hitLog;
  hosts: typeof hosts;
  http: typeof http;
  limits: typeof limits;
  loot: typeof loot;
  music: typeof music;
  notes: typeof notes;
  passing: typeof passing;
  pictures: typeof pictures;
  play: typeof play;
  presets: typeof presets;
  sessions: typeof sessions;
  sight: typeof sight;
  sounds: typeof sounds;
  summons: typeof summons;
  table: typeof table;
  usage: typeof usage;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
