// Named poses, faces and camera shots. Bone values are Euler angles in radians on VRM humanoid bone names.
const curl = (side, a) => { const s = side === 'left' ? -1 : 1, o = {}; for (const f of ['Index', 'Middle', 'Ring', 'Little']) { o[`${side}${f}Proximal`] = [0, 0, s * a]; o[`${side}${f}Intermediate`] = [0, 0, s * a * 1.2]; o[`${side}${f}Distal`] = [0, 0, s * a * 0.7]; } return o; };
const armsDown = { leftUpperArm: [0.05, 0, -0.66], rightUpperArm: [0.05, 0, 0.66], leftLowerArm: [-0.15, 0, -0.08], rightLowerArm: [-0.15, 0, 0.08], ...curl('left', 0.3), ...curl('right', 0.3) };

// A pose is either bone angles, or one moment of a motion-capture clip (frac: 0 start, 1 end), which looks more natural.
export const POSES = {
  rest: { bones: {} },
  stand: { clip: 'idle', frac: 0 },
  'stand, arms down': { bones: { ...armsDown, hips: [0, 0, 0.03], spine: [0, 0, -0.03], head: [0.02, -0.04, 0.03] } },
  wave: { clip: 'wave', frac: 0.5, face: { mouthSmileLeft: 0.7, mouthSmileRight: 0.7 } },
  seated: { clip: 'sit', frac: 0.9 },
  talking: { clip: 'talk', frac: 0.6 },
  laughing: { clip: 'laugh', frac: 0.5, face: { mouthSmileLeft: 0.8, mouthSmileRight: 0.8, cheekSquintLeft: 0.4, cheekSquintRight: 0.4 } },
  'mid step': { clip: 'walk', frac: 0.25 },
  running: { clip: 'run', frac: 0.3 },
  'dance, arms wide': { clip: 'dance', frac: 0.5 },
};

export const FACES = {
  neutral: {},
  smile: { mouthSmileLeft: 0.75, mouthSmileRight: 0.75, cheekSquintLeft: 0.3, cheekSquintRight: 0.3 },
  'soft smile': { mouthSmileLeft: 0.35, mouthSmileRight: 0.35 },
  surprised: { browInnerUp: 0.8, browOuterUpLeft: 0.7, browOuterUpRight: 0.7, eyeWideLeft: 0.7, eyeWideRight: 0.7, jawOpen: 0.25 },
  angry: { browDownLeft: 0.8, browDownRight: 0.8, mouthFrownLeft: 0.4, mouthFrownRight: 0.4 },
  sad: { browInnerUp: 0.7, mouthFrownLeft: 0.6, mouthFrownRight: 0.6 },
  wink: { eyeBlinkLeft: 1, mouthSmileLeft: 0.5, mouthSmileRight: 0.3 },
  'eyes closed': { eyeBlinkLeft: 1, eyeBlinkRight: 1 },
};

// camera positions for a 1.65 m character; scaled by height
export const SHOTS = {
  full: { position: [0, 1.0, 6.2], target: [0, 0.86, 0], fov: 20 },
  'three quarter': { position: [3.2, 1.15, 5.2], target: [0, 0.86, 0], fov: 20 },
  bust: { position: [0, 1.42, 2.3], target: [0, 1.38, 0], fov: 20 },
  face: { position: [0, 1.56, 1.25], target: [0, 1.545, 0], fov: 18 },
  'face three quarter': { position: [0.75, 1.56, 1.0], target: [0, 1.545, 0], fov: 18 },
  side: { position: [6.2, 1.0, 0], target: [0, 0.86, 0], fov: 20 },
  back: { position: [0, 1.0, -6.2], target: [0, 0.86, 0], fov: 20 },
};

export const HELP = {
  about: 'Character studio. Send one command object, or a list of them, to studio.run(). Every result has ok: true or ok: false with an error that lists the valid names.',
  commands: {
    load: '{do:"load", url:"characters/sonakshi.glb"} or base64. Returns the same as list.',
    list: 'Clips, poses, faces, morphs, bones, parts and shots of the loaded character.',
    play: '{do:"play", clip:"walk", loop:true, speed:1, fade:0.3, at:0}',
    stop: 'Stops motion and returns to the rest pose.', pause: 'Freezes motion.', resume: 'Continues motion.', seek: '{do:"seek", time:1.5}',
    pose: '{do:"pose", name:"wave"} or {do:"pose", bones:{head:[0.1,0.3,0]}} (radians, added on top), {reset:true} clears first.',
    savePose: '{do:"savePose", name:"my pose"} keeps the current pose in this browser.',
    face: '{do:"face", name:"smile"} or {do:"face", values:{jawOpen:0.3}}, blink:false stops blinking.',
    look: '{do:"look", at:"camera"} or at:[x,y,z]; {off:true} stops.',
    camera: '{do:"camera", shot:"face"} or {position:[x,y,z], target:[x,y,z], fov:20}',
    stage: '{do:"stage", background:"#202428", floor:false, exposure:0.8, light:1}',
    show: '{do:"show", parts:["shirt"]}', hide: '{do:"hide", parts:["shirt"]} (clothing layers only; the body under clothes is not in the model)',
    snapshot: '{do:"snapshot", width:1024, height:1024, type:"jpeg"} returns image as a data URL.',
    frames: '{do:"frames", clip:"dance", count:24, fps:12, width:512, height:512} returns a list of data URLs for a video.',
    step: '{do:"step", dt:0.033} advances time by hand and stops the automatic clock; {do:"clock", auto:true} restarts it.',
    wait: '{do:"wait", seconds:1}',
  },
  units: 'Metres, y up, the character faces +z. Angles are radians.',
};
