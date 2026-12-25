import type { Point } from '../types';

/**
 * Where the map sits on screen. A world point p lands at p * zoom + (x, y) in CSS pixels, so x
 * and y are the pan and zoom is screen pixels per world pixel.
 */
export interface Camera
{
    x: number;
    y: number;
    zoom: number;
}

interface Size
{
    width: number;
    height: number;
}

export function toWorld(camera: Camera, screen: Point): Point
{
    return { x: (screen.x - camera.x) / camera.zoom, y: (screen.y - camera.y) / camera.zoom };
}

export function toScreen(camera: Camera, world: Point): Point
{
    return { x: world.x * camera.zoom + camera.x, y: world.y * camera.zoom + camera.y };
}

export function panBy(camera: Camera, dx: number, dy: number): Camera
{
    return { ...camera, x: camera.x + dx, y: camera.y + dy };
}

/** Zooms by factor, clamped to min and max, keeping the world point under `screen` in place. */
export function zoomAt(
    camera: Camera,
    screen: Point,
    factor: number,
    min: number,
    max: number,
): Camera
{
    const zoom = Math.min(max, Math.max(min, camera.zoom * factor));
    const anchor = toWorld(camera, screen);

    return { x: screen.x - anchor.x * zoom, y: screen.y - anchor.y * zoom, zoom };
}

/** The whole map centred on screen, with a small margin around it. */
export function fitCamera(map: Size, view: Size): Camera
{
    const zoom = Math.min(view.width / map.width, view.height / map.height) * 0.95;

    return {
        x: (view.width - map.width * zoom) / 2,
        y: (view.height - map.height * zoom) / 2,
        zoom,
    };
}

/** The magnifier's size, on screen the same as in styles/ttrpg.css, and how far its middle stays from the finger. */
export const loupeSize = 120;
const loupeGap = 110;

/**
 * Where the magnifier's middle goes: above the finger, and beside it, on the roomier side, near the
 * top of the screen, so it stays in view and the finger never covers it.
 */
export function loupeAt(finger: Point, view: Size): Point
{
    const edge = loupeSize / 2 + 8;
    const y = Math.max(edge, finger.y - loupeGap);
    const beside = Math.sqrt(Math.max(0, loupeGap ** 2 - (finger.y - y) ** 2));
    const x = finger.x + (finger.x < view.width / 2 ? beside : -beside);

    return { x: Math.min(view.width - edge, Math.max(edge, x)), y };
}

/** A world point in the middle of the screen, at a zoom. */
export function centerOn(point: Point, view: Size, zoom: number): Camera
{
    return { x: view.width / 2 - point.x * zoom, y: view.height / 2 - point.y * zoom, zoom };
}
