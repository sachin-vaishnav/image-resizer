import React, { useRef, useState } from "react";
import { FaArrowsRotate } from "react-icons/fa6";

/**
 * ResizableCropper (pure React + CSS, no Tailwind)
 * Rotation-correct edges/corners: frame position is updated via local-center shift -> world.
 * Edges: inward = crop preserve; outward = edge-anchored auto-zoom to cover (no black gaps, no slide on dragged side)
 */
export default function ResizableCropper({
  // src = "/src/assets/ImageCropping.png",
  src = "https://images.unsplash.com/photo-1519681393784-d120267933ba?q=80&w=1600&auto=format&fit=crop",
  initial = { x: 80, y: 80, w: 360, h: 240 },
  minSize = { w: 80, h: 80 },
  className = "",
}) {
  const stageRef = useRef(null);
  const dragRef = useRef(null);

  const [box, setBox] = useState(initial);
  const [imgSize, setImgSize] = useState({ w: initial.w, h: initial.h });
  const [imgPos, setImgPos] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);

  const getPoint = (e) => {
    const rect = stageRef.current?.getBoundingClientRect();
    return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
  };

  const clampSize = (w, h) => ({ w: Math.max(minSize.w, w), h: Math.max(minSize.h, h) });

  // world -> local (rotate by -θ)
  const toLocal = (dx, dy, cos, sin) => ({ ldx: dx * cos + dy * sin, ldy: -dx * sin + dy * cos });
  // local -> world (rotate by +θ)
  const toWorld = (lx, ly, cos, sin) => ({ dx: lx * cos - ly * sin, dy: lx * sin + ly * cos });

  const getEdgePivot = (type, frame) => {
    const { w, h } = frame;
    switch (type) {
      case "edge-e": return { x: 0, y: h / 2 };
      case "edge-w": return { x: w, y: h / 2 };
      case "edge-s": return { x: w / 2, y: 0 };
      case "edge-n": return { x: w / 2, y: h };
      default: return { x: w / 2, y: h / 2 };
    }
  };

  const scaleAroundPivot = ({ currImgSize, currImgPos, s, pivot }) => {
    const icx = currImgPos.x + currImgSize.w / 2;
    const icy = currImgPos.y + currImgSize.h / 2;
    const offX = icx - pivot.x;
    const offY = icy - pivot.y;
    const newW = currImgSize.w * s;
    const newH = currImgSize.h * s;
    const nextICX = pivot.x + offX * s;
    const nextICY = pivot.y + offY * s;
    return {
      size: { w: newW, h: newH },
      pos: { x: nextICX - newW / 2, y: nextICY - newH / 2 },
    };
  };

  const ensureCover = ({ type, frame, size, pos }) => {
    let outSize = { ...size };
    let outPos = { ...pos };

    const left = () => outPos.x;
    const top = () => outPos.y;
    const right = () => outPos.x + outSize.w;
    const bottom = () => outPos.y + outSize.h;

    if (type === "edge-e") {
      if (right() < frame.w) {
        const pivot = { x: 0, y: frame.h / 2 };
        const s = frame.w / Math.max(1e-6, right());
        const scaled = scaleAroundPivot({ currImgSize: outSize, currImgPos: outPos, s, pivot });
        outSize = scaled.size; outPos = scaled.pos;
      }
    } else if (type === "edge-w") {
      if (left() > 0) {
        const pivot = { x: frame.w, y: frame.h / 2 };
        const s = frame.w / Math.max(1e-6, frame.w - left());
        const scaled = scaleAroundPivot({ currImgSize: outSize, currImgPos: outPos, s, pivot });
        outSize = scaled.size; outPos = scaled.pos;
      }
    } else if (type === "edge-s") {
      if (bottom() < frame.h) {
        const pivot = { x: frame.w / 2, y: 0 };
        const s = frame.h / Math.max(1e-6, bottom());
        const scaled = scaleAroundPivot({ currImgSize: outSize, currImgPos: outPos, s, pivot });
        outSize = scaled.size; outPos = scaled.pos;
      }
    } else if (type === "edge-n") {
      if (top() > 0) {
        const pivot = { x: frame.w / 2, y: frame.h };
        const s = frame.h / Math.max(1e-6, frame.h - top());
        const scaled = scaleAroundPivot({ currImgSize: outSize, currImgPos: outPos, s, pivot });
        outSize = scaled.size; outPos = scaled.pos;
      }
    }

    // If still smaller on any axis -> scale up around dragged-edge-opposite pivot
    if (outSize.w < frame.w || outSize.h < frame.h) {
      const s = Math.max(frame.w / outSize.w, frame.h / outSize.h);
      const pivot = getEdgePivot(type, frame);
      const scaled = scaleAroundPivot({ currImgSize: outSize, currImgPos: outPos, s, pivot });
      outSize = scaled.size; outPos = scaled.pos;
    }

    // Minimal translation clamp
    if (left() > 0) outPos.x = 0;
    if (right() < frame.w) outPos.x = frame.w - outSize.w;
    if (top() > 0) outPos.y = 0;
    if (bottom() < frame.h) outPos.y = frame.h - outSize.h;

    return { size: outSize, pos: outPos };
  };

  const startDrag = (type, e) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget?.setPointerCapture?.(e.pointerId);
    const p = getPoint(e);

    if (type === "rotate") {
      // rotate around cropbox center (not stage center)
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const ang = Math.atan2(p.y - cy, p.x - cx) * (180 / Math.PI);
      dragRef.current = { type, startAngle: ang, startRotation: rotation, cx, cy };
    } else {
      const rad = (rotation * Math.PI) / 180;
      dragRef.current = {
        type,
        startX: p.x,
        startY: p.y,
        startBox: { ...box },
        startImgSize: { ...imgSize },
        startImgPos: { ...imgPos },
        startRotation: rotation,
        cos: Math.cos(rad),
        sin: Math.sin(rad),
      };
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", endDrag, { once: true });
  };

  const endDrag = () => {
    dragRef.current = null;
    window.removeEventListener("pointermove", onMove);
  };

  const onMove = (e) => {
    const d = dragRef.current; 
    if (!d) return;
    e.preventDefault();
    const p = getPoint(e);

    if (d.type === "rotate") {
      const ang = Math.atan2(p.y - d.cy, p.x - d.cx) * (180 / Math.PI);
      const diff = ang - d.startAngle;
      let newRot = d.startRotation + diff;
      newRot = (newRot % 360 + 360) % 360;
      setRotation(newRot);
      return;
    }

    // world delta
    const dx = p.x - d.startX;
    const dy = p.y - d.startY;

    const { type, startBox, startImgSize, startImgPos, cos, sin } = d;
    const { ldx, ldy } = toLocal(dx, dy, cos, sin);

    // We'll compute new size (local) and center shift (local), then map to world.
    let nextW = startBox.w;
    let nextH = startBox.h;
    let shiftLocalX = 0;
    let shiftLocalY = 0;

    let newImgSize = { ...startImgSize };
    let newImgPos = { ...startImgPos };

    // ----- MOVE (move whole frame + image together) -----
    if (type === "move") {
      const newX = startBox.x + dx;
      const newY = startBox.y + dy;
      setBox({ ...startBox, x: newX, y: newY });
      // image stays same relative to frame
      return;
    }

    // ----- EDGES (local) -> center-shift math -----
    if (type === "edge-e") {
      nextW = Math.max(minSize.w, startBox.w + ldx);
      const dw = nextW - startBox.w;
      shiftLocalX = +dw / 2; // move center toward +X (anchoring W)
      // edge-e: natural crop on right
    } else if (type === "edge-w") {
      const newW = Math.max(minSize.w, startBox.w - ldx);
      nextW = newW;

      const dw = nextW - startBox.w;
      shiftLocalX = -dw / 2; // anchor the right side

      // crop from LEFT (dragged) side on both shrink/grow to avoid sliding
      const deltaLeft = startBox.w - newW; // >0 shrink, <0 grow
      newImgPos.x = startImgPos.x - deltaLeft;
    } else if (type === "edge-s") {
      nextH = Math.max(minSize.h, startBox.h + ldy);
      const dh = nextH - startBox.h;
      shiftLocalY = +dh / 2; // toward +Y (anchoring N)
      // edge-s: natural crop on bottom
    } else if (type === "edge-n") {
      nextH = Math.max(minSize.h, startBox.h - ldy);
      const dh = nextH - startBox.h;
      shiftLocalY = -dh / 2; // toward -Y (anchoring S)
      // crop from TOP (dragged) side on both shrink/grow to avoid sliding
      const deltaTop = startBox.h - nextH;
      newImgPos.y = startImgPos.y - deltaTop;
    }

    // ----- CORNERS (local) -> center-shift math + image uniform scale -----
    if (type.startsWith("corner")) {
      // compute clamped new size in local from ldx/ldy
      let clW = startBox.w, clH = startBox.h;
      let sx = 0, sy = 0; // local shift signs

      if (type.endsWith("-nw")) {
        const cl = clampSize(startBox.w - ldx, startBox.h - ldy);
        clW = cl.w; clH = cl.h; sx = -1; sy = -1;
      } else if (type.endsWith("-ne")) {
        const cl = clampSize(startBox.w + ldx, startBox.h - ldy);
        clW = cl.w; clH = cl.h; sx = +1; sy = -1;
      } else if (type.endsWith("-sw")) {
        const cl = clampSize(startBox.w - ldx, startBox.h + ldy);
        clW = cl.w; clH = cl.h; sx = -1; sy = +1;
      } else if (type.endsWith("-se")) {
        const cl = clampSize(startBox.w + ldx, startBox.h + ldy);
        clW = cl.w; clH = cl.h; sx = +1; sy = +1;
      }

      const dw = clW - startBox.w;
      const dh = clH - startBox.h;
      nextW = clW; nextH = clH;

      // center shift in local from opposite-corner anchoring
      shiftLocalX = (sx * dw) / 2;
      shiftLocalY = (sy * dh) / 2;

      // image uniform zoom around frame center (local)
      const s = Math.max(nextW / startBox.w, nextH / startBox.h);
      const startFCX = startBox.w / 2, startFCY = startBox.h / 2;
      const startICX = startImgPos.x + startImgSize.w / 2;
      const startICY = startImgPos.y + startImgSize.h / 2;
      const offX = startICX - startFCX;
      const offY = startICY - startFCY;
      const nextFCX = nextW / 2, nextFCY = nextH / 2;
      const nextICX = nextFCX + offX * s;
      const nextICY = nextFCY + offY * s;
      newImgSize = { w: startImgSize.w * s, h: startImgSize.h * s };
      newImgPos = { x: nextICX - newImgSize.w / 2, y: nextICY - newImgSize.h / 2 };
    }

    // Map local center shift -> world, then rebuild box from center + size
    const startCX = startBox.x + startBox.w / 2;
    const startCY = startBox.y + startBox.h / 2;
    const { dx: cdx, dy: cdy } = toWorld(shiftLocalX, shiftLocalY, d.cos, d.sin);
    const nextCX = startCX + cdx;
    const nextCY = startCY + cdy;

    const nextBox = {
      x: nextCX - nextW / 2,
      y: nextCY - nextH / 2,
      w: nextW,
      h: nextH,
    };

    // Final: ensure cover in local frame
    const pass = ensureCover({
      type,
      frame: { w: nextBox.w, h: nextBox.h },
      size: newImgSize,
      pos: newImgPos,
    });

    setBox(nextBox);
    setImgSize(pass.size);
    setImgPos(pass.pos);
  };

  return (
    <div style={{ padding: "2%" }}>
      <div className={["rc-wrapper", className].filter(Boolean).join(" ")}>
        <style>{`
          @keyframes float {
            0%, 100% { transform: translateY(0px); }
            50% { transform: translateY(-3px); }
          }
          @keyframes glow-pulse {
            0%, 100% { box-shadow: 0 0 20px rgba(99, 102, 241, 0.3), 0 0 40px rgba(99, 102, 241, 0.1); }
            50% { box-shadow: 0 0 30px rgba(99, 102, 241, 0.5), 0 0 60px rgba(99, 102, 241, 0.2); }
          }
          .rc-wrapper { 
            position: relative; 
            width: 100%; 
            height: 90vh; 
            padding: 0vh; 
            border: 1px solid #e0e7ff;
            background: linear-gradient(135deg, #f0f9ff 0%, #faf5ff 50%, #fef3c7 100%);
            border-radius: 24px; 
            overflow: hidden; 
            user-select: none;
            box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.1), 
                        inset 0 2px 4px 0 rgba(255, 255, 255, 0.6);
          }
          .rc-wrapper::before {
            content: '';
            position: absolute;
            top: -50%;
            left: -50%;
            width: 200%;
            height: 200%;
            background: radial-gradient(circle, rgba(99, 102, 241, 0.03) 0%, transparent 70%);
            animation: float 6s ease-in-out infinite;
          }
          .rc-wrapper, .rc-cropbox, .rc-edge, .rc-corner, .rc-move { touch-action: none; }
          .rc-stage { position: absolute; inset: 0; top: 50%; left: 53%; transform: translate(-50%, -50%); }
          .rc-cropbox { 
            position: absolute; 
            border: 2px solid #6366f1;
            border-radius: 16px;
            background: linear-gradient(to bottom, rgba(255,255,255,0.05), rgba(255,255,255,0));
            box-shadow: 0 0 0 9999px rgba(0,0,0,0.4), 
                        0 20px 40px rgba(99, 102, 241, 0.2),
                        inset 0 1px 3px rgba(255, 255, 255, 0.3);
            animation: glow-pulse 3s ease-in-out infinite;
          }
          .rc-imgwrap { 
            position: absolute; 
            inset: 0; 
            overflow: hidden; 
            background: #000; 
            border-radius: 14px;
            box-shadow: inset 0 2px 8px rgba(0,0,0,0.1);
          }
          .rc-img { position: absolute; display: block; pointer-events: none; left: 0; top: 0; }
          .rc-move { position: absolute; inset: 0; cursor: move; z-index: 1; }
          .rc-corner, .rc-edge { z-index: 2; }
          .rc-corner { 
            position: absolute; 
            width: 18px; 
            height: 18px; 
            background: linear-gradient(135deg, #ffffff 0%, #f3f4f6 100%);
            border: 2.5px solid #6366f1; 
            border-radius: 50%; 
            box-shadow: 0 4px 12px rgba(99, 102, 241, 0.3), 
                        0 0 0 4px rgba(99, 102, 241, 0.1),
                        inset 0 -1px 3px rgba(0,0,0,0.1);
            transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
          }
          .rc-corner:hover {
            transform: scale(1.4);
            background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
            border-color: #4f46e5;
            box-shadow: 0 8px 24px rgba(99, 102, 241, 0.5), 
                        0 0 0 6px rgba(99, 102, 241, 0.2),
                        0 0 30px rgba(99, 102, 241, 0.3);
          }
          .rc-corner.nw { left: -9px; top: -9px; cursor: nwse-resize; }
          .rc-corner.ne { right: -9px; top: -9px; cursor: nesw-resize; }
          .rc-corner.sw { left: -9px; bottom: -9px; cursor: nesw-resize; }
          .rc-corner.se { right: -9px; bottom: -9px; cursor: nwse-resize; }
          .rc-edge { 
            position: absolute; 
            background: linear-gradient(135deg, rgba(255, 255, 255, 0.9), rgba(243, 244, 246, 0.9));
            border: 1px solid rgba(99, 102, 241, 0.3); 
            box-shadow: 0 4px 12px rgba(99, 102, 241, 0.15),
                        inset 0 1px 2px rgba(255, 255, 255, 0.5);
            backdrop-filter: blur(8px);
            transition: all 0.3s ease;
          }
          .rc-edge:hover {
            background: linear-gradient(135deg, #6366f1, #8b5cf6);
            border-color: #4f46e5;
            box-shadow: 0 6px 20px rgba(99, 102, 241, 0.4),
                        0 0 20px rgba(99, 102, 241, 0.3);
            transform: scale(1.08);
          }
          .rc-edge.n { left: 50%; top: -9px; transform: translateX(-50%); width: 90px; height: 6px; border-radius: 12px; cursor: n-resize; }
          .rc-edge.s { left: 50%; bottom: -9px; transform: translateX(-50%); width: 90px; height: 6px; border-radius: 12px; cursor: s-resize; }
          .rc-edge.w { top: 50%; left: -9px; transform: translateY(-50%); width: 6px; height: 90px; border-radius: 12px; cursor: w-resize; }
          .rc-edge.e { top: 50%; right: -9px; transform: translateY(-50%); width: 6px; border-radius: 12px; height: 90px; cursor: e-resize; }
          .rc-edge.n:hover, .rc-edge.s:hover { transform: translateX(-50%) scale(1.08); }
          .rc-edge.w:hover, .rc-edge.e:hover { transform: translateY(-50%) scale(1.08); }
          .rc-rotate { 
            position: absolute; 
            top: -70px; 
            left: 50%; 
            transform: translateX(-50%); 
            width: 30px; 
            height: 30px; 
            background: linear-gradient(135deg, #ffffff 0%, #f3f4f6 100%);
            border: 1px solid #6366f1; 
            border-radius: 50%; 
            cursor: grab; 
            display: flex; 
            align-items: center; 
            justify-content: center; 
            z-index: 10; 
            transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
          }
          .rc-rotate:hover {
            transform: translateX(-50%) scale(1.08);
            background: linear-gradient(135deg, rgb(218, 219, 255), rgb(238, 235, 245));
          }
        `}</style>

        <div ref={stageRef} className="rc-stage">
          <div
            className="rc-cropbox"
            style={{
              left: box.x,
              top: box.y,
              width: box.w,
              height: box.h,
              transform: `rotate(${rotation}deg)`,
              transformOrigin: "center center",
            }}
          >
            <div className="rc-imgwrap">
              <img
                className="rc-img"
                src={src}
                alt="to-crop"
                draggable={false}
                style={{ width: imgSize.w, height: imgSize.h, left: imgPos.x, top: imgPos.y }}
              />
            </div>

            {/* Move whole frame */}
            <div className="rc-move" onPointerDown={(e) => startDrag("move", e)} title="Drag to move" />

            {/* Corners */}
            {[
              { key: "nw", type: "corner-nw" },
              { key: "ne", type: "corner-ne" },
              { key: "sw", type: "corner-sw" },
              { key: "se", type: "corner-se" },
            ].map(({ key, type }) => {
              const normalized = ((rotation % 360) + 360) % 360;
              const q = Math.round(normalized / 90) % 4;

              const cornerCursors = {
                "corner-nw": ["nwse-resize", "nesw-resize", "nwse-resize", "nesw-resize"],
                "corner-ne": ["nesw-resize", "nwse-resize", "nesw-resize", "nwse-resize"],
                "corner-sw": ["nesw-resize", "nwse-resize", "nesw-resize", "nwse-resize"],
                "corner-se": ["nwse-resize", "nesw-resize", "nwse-resize", "nesw-resize"],
              };

              return (
                <div
                  key={key}
                  className={`rc-corner ${key}`}
                  onPointerDown={(e) => startDrag(type, e)}
                  style={{ cursor: cornerCursors[type][q] }}
                  title="Corner: zoom & resize"
                />
              );
            })}

            {/* Edges */}
            {["n", "s", "w", "e"].map((dir) => {
              const normalized = ((rotation % 360) + 360) % 360;
              const q = Math.round(normalized / 90) % 4;

              const edgeCursors = {
                n: ["n-resize", "e-resize", "s-resize", "w-resize"],
                s: ["s-resize", "w-resize", "n-resize", "e-resize"],
                w: ["w-resize", "n-resize", "e-resize", "s-resize"],
                e: ["e-resize", "s-resize", "w-resize", "n-resize"],
              };

              return (
                <div
                  key={dir}
                  className={`rc-edge ${dir}`}
                  onPointerDown={(e) => startDrag(`edge-${dir}`, e)}
                  style={{ cursor: edgeCursors[dir][q] }}
                  title={`Edge ${dir.toUpperCase()}`}
                />
              );
            })}

            {/* Rotation */}
            <div className="rc-rotate" onPointerDown={(e) => startDrag("rotate", e)} title="Rotate">
              <FaArrowsRotate size={14} color="#4a5568" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
