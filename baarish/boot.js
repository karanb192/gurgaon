// Checks the machine before loading the game, so an old phone gets a sentence instead of a blank page.
const say = (t) => { const l = document.getElementById('load'); l.className = 'bad'; document.getElementById('l-say').textContent = t; };
window.__fail = say;
const gl = document.createElement('canvas').getContext('webgl2');
if (!gl) say('This game needs WebGL 2, and this browser will not give it any. Try a current Chrome, Safari, Edge or Firefox, with graphics acceleration switched on.');
else if (!gl.getExtension('EXT_color_buffer_float')) say('The water needs a graphics chip that can write decimal numbers (float render targets), and this one cannot. A newer phone or any laptop from the last ten years will do.');
else { gl.getExtension('WEBGL_lose_context')?.loseContext(); import('./main.js').catch(e => { console.error(e); say('The game failed to start. Reload the page once; if it happens again, the graphics driver has refused: ' + String(e.message).slice(0, 140)); }); }
