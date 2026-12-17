// Saved background: liquid gradient + water surface simulation (cursor drags a smooth wake).
// To restore: paste this block into index.html in place of the current background block.
// Needs `reduce` (prefers-reduced-motion flag) and <canvas id="bg"> from index.html.
  // liquid gradient background (WebGL) over a simulated water surface: the pointer drags a smooth wake
  (function(){
    var cv = document.getElementById('bg');
    var gl = cv.getContext('webgl', {antialias:false});
    function flat(){ cv.style.background = 'radial-gradient(ellipse at 30% 20%,#13204f,#0d0f12 70%)'; }
    if (!gl) return flat();
    var hf = gl.getExtension('OES_texture_half_float'); gl.getExtension('OES_texture_half_float_linear'); gl.getExtension('EXT_color_buffer_half_float');
    var ff = gl.getExtension('OES_texture_float'); gl.getExtension('OES_texture_float_linear');
    var TYPE = ff ? gl.FLOAT : hf ? hf.HALF_FLOAT_OES : null;
    if (TYPE === null) return flat();
    var SCALE = 0.5, SIM = 0.25;
    var VS = 'attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
    // water step: r = height, g = velocity; the pointer pushes the surface down along its last segment
    var SIMFS = [
      'precision highp float;varying vec2 uv;uniform sampler2D s;uniform vec2 px;uniform vec2 a;uniform vec2 b;uniform float force;uniform float asp;',
      'float seg(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-6),0.,1.);return length(pa-ba*h);}',
      'void main(){vec4 i=texture2D(s,uv);',
      ' float avg=(texture2D(s,uv+vec2(px.x,0.)).r+texture2D(s,uv-vec2(px.x,0.)).r+texture2D(s,uv+vec2(0.,px.y)).r+texture2D(s,uv-vec2(0.,px.y)).r)*.25;',
      ' i.g+=(avg-i.r)*2.; i.g*=.975; i.r+=i.g; i.r*=.993;',
      ' vec2 k=vec2(asp,1.); float d=seg(uv*k,a*k,b*k); i.r-=force*smoothstep(.08,0.,d);',
      ' gl_FragColor=i;}'
    ].join('\n');
    var FS = [
      'precision highp float;varying vec2 uv;uniform vec2 r;uniform float t;uniform sampler2D w;uniform vec2 px;',
      'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
      'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}',
      'float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p*=2.02;a*=.5;}return v;}',
      'void main(){',
      ' vec2 g=vec2(texture2D(w,uv+vec2(px.x,0.)).r-texture2D(w,uv-vec2(px.x,0.)).r,texture2D(w,uv+vec2(0.,px.y)).r-texture2D(w,uv-vec2(0.,px.y)).r);',
      ' float asp=r.x/r.y; vec2 p=uv*vec2(asp,1.)+g*3.;',
      ' float tt=t*.12;',
      ' vec2 q=vec2(fbm(p+tt),fbm(p+vec2(5.2,1.3)-tt));',
      ' vec2 w2=vec2(fbm(p+3.*q+vec2(1.7,9.2)+tt*.5),fbm(p+3.*q+vec2(8.3,2.8)));',
      ' float f=fbm(p+3.*w2);',
      ' vec3 c=mix(vec3(.04,.05,.07),vec3(.1,.15,.45),clamp(f*f*2.,0.,1.));',
      ' c=mix(c,vec3(.02,.35,.4),clamp(length(q)*.5,0.,1.)*.5);',
      ' c=mix(c,vec3(.35,.2,.6),clamp(w2.x*w2.x,0.,1.)*.35);',
      ' c*=.75; c*=1.-.45*length(uv-vec2(.5,.45));',
      ' c+=vec3(.35,.5,1.)*clamp(dot(g,vec2(-.6,.8))*30.,0.,1.)*.2;',
      ' gl_FragColor=vec4(c,1.);}'
    ].join('\n');
    function prog(fs){ var p = gl.createProgram();
      [[gl.VERTEX_SHADER,VS],[gl.FRAGMENT_SHADER,fs]].forEach(function(x){ var s=gl.createShader(x[0]); gl.shaderSource(s,x[1]); gl.compileShader(s); gl.attachShader(p,s); });
      gl.linkProgram(p); return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null; }
    var simP = prog(SIMFS), drawP = prog(FS);
    if (!simP || !drawP) return flat();
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
    function bindQuad(p){ var l = gl.getAttribLocation(p,'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l,2,gl.FLOAT,false,0,0); }
    function U(p,n){ return gl.getUniformLocation(p,n); }
    var W, H, sw, sh, tex = [], fbo = [], cur = 0, ok = true;
    function makeTarget(w,h){
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, TYPE, null);
      var f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) ok = false;
      gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT); return [t,f]; }
    function size(){
      W = innerWidth; H = innerHeight; cv.width = Math.round(W*SCALE); cv.height = Math.round(H*SCALE);
      sw = Math.max(64, Math.round(W*SIM)); sh = Math.max(64, Math.round(H*SIM));
      for (var i=0;i<2;i++){ var x = makeTarget(sw, sh); tex[i] = x[0]; fbo[i] = x[1]; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    size(); if (!ok) return flat();
    addEventListener('resize', size);
    var A = null, B = null, force = 0;
    addEventListener('pointermove', function(e){
      var p = [e.clientX / W, 1 - e.clientY / H];
      var prev = B || p, moved = Math.hypot((p[0]-prev[0])*W, (p[1]-prev[1])*H);
      if (!A) A = p;          // A stays at the last applied point, so the next step covers the whole path since then
      B = p; force = Math.min(.018, force + moved * .00012);
    }, {passive:true});
    addEventListener('pointerdown', function(e){ var p = [e.clientX / W, 1 - e.clientY / H]; A = p; B = p; force = .03; }, {passive:true});
    var t0 = performance.now();
    function step(){
      gl.useProgram(simP); bindQuad(simP);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[1-cur]); gl.viewport(0,0,sw,sh);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[cur]); gl.uniform1i(U(simP,'s'), 0);
      gl.uniform2f(U(simP,'px'), 1/sw, 1/sh); gl.uniform1f(U(simP,'asp'), W/H);
      var a = A || [-9,-9], b = B || [-9,-9];
      gl.uniform2f(U(simP,'a'), a[0], a[1]); gl.uniform2f(U(simP,'b'), b[0], b[1]); gl.uniform1f(U(simP,'force'), force);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); cur = 1 - cur;
      A = B; force *= .6;   // the segment is applied once; a still pointer stops pushing
    }
    function draw(now){
      gl.useProgram(drawP); bindQuad(drawP);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0,0,cv.width,cv.height);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[cur]); gl.uniform1i(U(drawP,'w'), 0);
      gl.uniform2f(U(drawP,'r'), cv.width, cv.height); gl.uniform1f(U(drawP,'t'), (now - t0) / 1000); gl.uniform2f(U(drawP,'px'), 1/sw, 1/sh);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    function loop(now){ if (!document.hidden) { step(); draw(now); } requestAnimationFrame(loop); }
    if (reduce) draw(t0 + 20000); else requestAnimationFrame(loop);
  })();
