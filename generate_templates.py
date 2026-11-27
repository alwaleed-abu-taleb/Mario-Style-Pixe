#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""generate_templates.py — Build the printable PIXEL HERO paper coloring template.

Creates templates/hero_template_printable.png with 4 black corner fiducials
matching vision_scanner.py's canonical quad and 5 distinct coloring zones
(hair, head, body, legs, shoes) aligned exactly to ZONES["hero"].

Run:
    python generate_templates.py
    python generate_templates.py --demo-colored docs/images/hero_template_colored.png
"""

from __future__ import annotations

import argparse
import os
import cv2
import numpy as np


WIDTH, HEIGHT = 900, 1200
# Same quad coordinates as vision_scanner._SYNTH_QUAD (centers of 46px markers at 30px inset)
QX, QY, QW, QH = 53, 53, 794, 1094


def X(f: float) -> int:
    return int(round(QX + f * QW))


def Y(f: float) -> int:
    return int(round(QY + f * QH))


def draw_hero_template(colored: bool = False, demo_colors: dict | None = None) -> np.ndarray:
    """Draw the printable Main Hero coloring sheet (or digitally colored demo)."""
    img = np.full((HEIGHT, WIDTH, 3), 255, np.uint8)
    ink = (20, 20, 28)
    line_w = 5

    # Default BGR demo colors matching the scanner test / default hero palette
    cols = demo_colors or {
        "hair":  (40, 55, 74),     # #4a3728 brown hair/cap
        "head":  (144, 192, 248),  # #f8c090 warm skin
        "body":  (219, 152, 52),   # #3498db cobalt jacket
        "legs":  (80, 62, 44),     # #2c3e50 navy trousers
        "shoes": (40, 48, 208),    # #d03028 red boots
    }

    # Polygon geometries strictly contained within ZONES["hero"] bands:
    # hair:  y in [0.045..0.162], x in [0.33..0.69]
    cap_poly = np.array([
        [X(0.35), Y(0.155)],
        [X(0.35), Y(0.085)],
        [X(0.41), Y(0.048)],
        [X(0.59), Y(0.048)],
        [X(0.65), Y(0.085)],
        [X(0.66), Y(0.125)],
        [X(0.71), Y(0.132)],
        [X(0.71), Y(0.158)],
        [X(0.34), Y(0.158)],
    ], np.int32)

    # head: y in [0.175..0.312], x in [0.37..0.63]
    head_poly = np.array([
        [X(0.37), Y(0.178)],
        [X(0.63), Y(0.178)],
        [X(0.64), Y(0.285)],
        [X(0.59), Y(0.310)],
        [X(0.41), Y(0.310)],
        [X(0.36), Y(0.285)],
    ], np.int32)

    # body (torso + outstretched arms): y in [0.326..0.632], x in [0.21..0.79]
    body_poly = np.array([
        [X(0.34), Y(0.326)],
        [X(0.66), Y(0.326)],
        [X(0.79), Y(0.420)],
        [X(0.76), Y(0.485)],
        [X(0.66), Y(0.435)],
        [X(0.66), Y(0.630)],
        [X(0.34), Y(0.630)],
        [X(0.34), Y(0.435)],
        [X(0.24), Y(0.485)],
        [X(0.21), Y(0.420)],
    ], np.int32)

    # legs (left & right pants): y in [0.646..0.832], x in [0.35..0.65]
    leg_l = np.array([
        [X(0.35), Y(0.646)],
        [X(0.48), Y(0.646)],
        [X(0.47), Y(0.832)],
        [X(0.34), Y(0.832)],
    ], np.int32)
    leg_r = np.array([
        [X(0.52), Y(0.646)],
        [X(0.65), Y(0.646)],
        [X(0.66), Y(0.832)],
        [X(0.53), Y(0.832)],
    ], np.int32)

    # shoes (left & right boots): y in [0.846..0.962], x in [0.31..0.71]
    shoe_l = np.array([
        [X(0.34), Y(0.846)],
        [X(0.48), Y(0.846)],
        [X(0.49), Y(0.962)],
        [X(0.31), Y(0.962)],
        [X(0.31), Y(0.915)],
    ], np.int32)
    shoe_r = np.array([
        [X(0.52), Y(0.846)],
        [X(0.66), Y(0.846)],
        [X(0.69), Y(0.915)],
        [X(0.71), Y(0.962)],
        [X(0.52), Y(0.962)],
    ], np.int32)

    if colored:
        cv2.fillPoly(img, [cap_poly], cols["hair"])
        cv2.fillPoly(img, [head_poly], cols["head"])
        cv2.fillPoly(img, [body_poly], cols["body"])
        cv2.fillPoly(img, [leg_l, leg_r], cols["legs"])
        cv2.fillPoly(img, [shoe_l, shoe_r], cols["shoes"])

    # Clean thick outlines
    cv2.polylines(img, [cap_poly], True, ink, line_w)
    cv2.polylines(img, [head_poly], True, ink, line_w)
    cv2.polylines(img, [body_poly], True, ink, line_w)
    cv2.polylines(img, [leg_l, leg_r], True, ink, line_w)
    cv2.polylines(img, [shoe_l, shoe_r], True, ink, line_w)

    # Cute minimal face details inside head (small enough not to skew skin fill)
    cv2.circle(img, (X(0.46), Y(0.240)), 6, ink, -1)
    cv2.circle(img, (X(0.57), Y(0.240)), 6, ink, -1)
    cv2.line(img, (X(0.48), Y(0.280)), (X(0.56), Y(0.280)), ink, 4)

    # Subtle jacket centerline seam & belt decoration inside body
    cv2.line(img, (X(0.34), Y(0.545)), (X(0.66), Y(0.545)), ink, 3)
    cv2.line(img, (X(0.50), Y(0.326)), (X(0.50), Y(0.545)), ink, 3)

    # Light-gray margin labels outside all ZONES["hero"] ROIs and outside figure
    # Intensity 226 > vision_scanner's 225 silhouette threshold so scanner ignores labels.
    guide_col = (226, 226, 226)
    labels = [
        ("HAIR",  0.105),
        ("HEAD",  0.245),
        ("BODY",  0.480),
        ("LEGS",  0.740),
        ("SHOES", 0.905),
    ]
    for lbl, yf in labels:
        cv2.putText(img, lbl, (X(0.02), Y(yf)), cv2.FONT_HERSHEY_SIMPLEX, 0.72, guide_col, 2, cv2.LINE_AA)

    # 4 corner fiducials (solid black 46x46 squares at 30px inset)
    m = 46
    for cx, cy in [(30, 30), (WIDTH - 30 - m, 30), (WIDTH - 30 - m, HEIGHT - 30 - m), (30, HEIGHT - 30 - m)]:
        cv2.rectangle(img, (cx, cy), (cx + m, cy + m), (0, 0, 0), -1)

    return img


def main() -> int:
    ap = argparse.ArgumentParser(description="Generate printable PIXEL HERO coloring template.")
    ap.add_argument("--out", default=os.path.join("templates", "hero_template_printable.png"),
                    help="Output blank printable template path")
    ap.add_argument("--demo-colored", default="",
                    help="Optional path to also write a digitally colored demo version")
    args = ap.parse_args()

    out_dir = os.path.dirname(args.out)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    blank = draw_hero_template(colored=False)
    cv2.imwrite(args.out, blank)
    print(f"Saved printable template -> {args.out}")

    if args.demo_colored:
        d_dir = os.path.dirname(args.demo_colored)
        if d_dir:
            os.makedirs(d_dir, exist_ok=True)
        demo = draw_hero_template(colored=True)
        cv2.imwrite(args.demo_colored, demo)
        print(f"Saved colored demo template -> {args.demo_colored}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
