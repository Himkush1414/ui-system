// Our own moving backgrounds. Everything is computed: no pictures, no videos,
// nothing by others. One pixel shader per scene, picked with SCENE.
// Coordinates: p.y runs 0..1 from top to bottom, p.x in the same unit, so the
// shapes keep their proportions on every screen. Time never jumps.

cbuffer Look : register(b0) {
    float2 size;   // pixels drawn
    float t;       // seconds x speed
    float light;   // 1: Light mode, 0: Dark
    float4 A;      // the three colours
    float4 B;
    float4 C;
};

float4 vs(uint id : SV_VertexID) : SV_Position {
    return float4((id << 1 & 2) * 2.0 - 1.0, 1.0 - (id & 2) * 2.0, 0, 1);
}

float hash(float2 p) {
    float3 q = frac(float3(p.xyx) * float3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return frac((q.x + q.y) * q.z);
}

float noise(float2 p) {
    float2 i = floor(p), f = frac(p);
    f = f * f * f * (f * (f * 6 - 15) + 10);
    return lerp(lerp(hash(i), hash(i + float2(1, 0)), f.x), lerp(hash(i + float2(0, 1)), hash(i + 1), f.x), f.y);
}

float fbm(float2 p) {
    float v = 0, a = .5;
    for (int i = 0; i < 4; i++) {
        v += a * noise(p);
        p = mul(p, float2x2(.8, .6, -.6, .8)) * 2.03 + 17.1;
        a *= .5;
    }
    return v;
}

float3 toLinear(float3 c) { return pow(abs(c), 2.2); }

// Night or paper: what the colours sit on.
float3 base(float2 p, float3 a, float3 b) {
    float3 night = lerp(a * .035 + .003, b * .055 + .004, smoothstep(0, 1.1, p.y));
    float3 day = lerp(lerp(1, a, .22), lerp(1, b, .34), smoothstep(0, 1.1, p.y));
    return lerp(night, day, light);
}

float3 aurora(float2 p, float3 a, float3 b, float3 c) {
    float3 col = base(p, a, c);
    for (int i = 0; i < 3; i++) {
        float k = i;
        float x = p.x * (1.1 + k * .35) + k * 3.7;
        float bend = fbm(float2(x * .9 - t * .018 * (1 + k * .4), t * .022 + k * 9)) - .5;
        float mid = .34 + k * .11 + bend * .62 + .05 * sin(x * 1.7 + t * .07 + k * 2);
        float d = p.y - mid;
        // A sharp lower hem, a long veil upwards, folds along it.
        float veil = exp(-max(-d, 0) * (3.0 + k)) * smoothstep(.10, -.02, d);
        float fold = .55 + .45 * noise(float2(x * 7 + bend * 5, t * .11 + k * 4));
        float3 tint = i == 0 ? a : i == 1 ? b : c;
        tint = lerp(tint, b, saturate(-d * 2.2));
        float s = veil * fold * (.62 - k * .10);
        col = lerp(col + tint * s, lerp(col, tint, s * .55), light);
    }
    // A few still, faint stars at night.
    float2 g = p * 62, cell = floor(g);
    float h = hash(cell);
    float star = smoothstep(.055, 0, length(frac(g) - .5 - (float2(hash(cell + 7), hash(cell + 3)) - .5) * .7)) * step(.93, h);
    col += star * (.25 + .25 * sin(t * .8 + h * 90)) * saturate(1.05 - p.y * 1.3) * (1 - light);
    return col;
}

// Long, soft folds: slow bends of a few broad ripples, lit from the upper left.
float cloth(float2 p, float w) {
    float2 q = mul(p, float2x2(.86, -.50, .50, .86));
    q.y += .30 * sin(q.x * 1.3 + w) + .16 * sin(q.x * 2.3 - w * 1.4 + 1.7);
    q.x += .22 * sin(q.y * 1.7 - w * .8);
    q.y += (noise(q * 1.1 + float2(w * .5, 3)) - .5) * .55;
    float v = q.y * 5.2;
    return .60 * sin(v) + .28 * sin(v * 1.9 + q.x * 1.6 - w * 1.2) + .12 * sin(v * 3.1 - q.x * 2.3 + w);
}

float3 silk(float2 p, float3 a, float3 b, float3 c) {
    float w = t * .06, e = .003;
    float h = cloth(p, w);
    float2 slope = float2(cloth(p + float2(e, 0), w) - h, cloth(p + float2(0, e), w) - h) / e;
    float3 n = normalize(float3(-slope * .20, 1));
    float lit = saturate(dot(n, normalize(float3(-.42, -.58, .70))));
    float3 half_ = normalize(float3(-.42, -.58, 1.70));
    float shine = pow(saturate(dot(n, half_)), 60) + .35 * pow(saturate(dot(n, half_)), 12);
    float across = saturate(p.x / (size.x / size.y) * .75 + p.y * .35 + h * .10);
    float3 tint = across < .5 ? lerp(a, b, smoothstep(0, 1, across * 2)) : lerp(b, c, smoothstep(0, 1, across * 2 - 1));
    float3 night = tint * (.035 + .66 * lit * lit * lit) + lerp(tint, 1, .35) * shine * .16;
    float3 day = lerp(1, tint, .40) * (.50 + .52 * lit) + shine * .10;
    return lerp(night, day, light);
}

float3 waves(float2 p, float3 a, float3 b, float3 c) {
    float3 sky = lerp(lerp(a * .16, c * .55, smoothstep(.05, .75, p.y)), lerp(lerp(1, a, .25), lerp(1, c, .5), smoothstep(0, .8, p.y)), light);
    // A soft sun low in the sky.
    float ratio = size.x / size.y;
    float d = length(p - float2(ratio * .68, .40));
    float3 col = sky + lerp(c, 1, .35) * (exp(-d * 5.5) * .55 + smoothstep(.105, .100, d) * .30) * lerp(1, .5, light);
    float px = 1.5 / size.y;
    for (int i = 0; i < 6; i++) {
        float k = i / 5.0;
        float s = t * (.020 + .055 * k);
        float x = p.x * (1.9 - k * .9) + i * 1.93;
        float y = .52 + k * .40
            + (.045 + .03 * k) * sin(x * 2.1 + s * 2.3)
            + (.020 + .02 * k) * sin(x * 4.7 - s * 3.1 + i)
            + .010 * sin(x * 9.1 + s * 4.0 + i * 2);
        float in_ = smoothstep(y - px, y + px, p.y);
        float3 tint = lerp(lerp(c, b, saturate(k * 1.7)), a, saturate(k * 1.5 - .5));
        float depth = saturate((p.y - y) * 3.2);
        float3 night = tint * lerp(.42 - .26 * k, .10, depth);
        float3 day = lerp(lerp(1, tint, .35 + .45 * k), tint * .9, depth * .6);
        float3 body = lerp(night, day, light);
        // Light catches the crest.
        body += exp(-(p.y - y) * 90) * lerp(tint, 1, .4) * (.20 - .13 * k);
        col = lerp(col, body, in_);
    }
    return col;
}

float3 drift(float2 p, float3 a, float3 b, float3 c) {
    float ratio = size.x / size.y;
    float3 col = base(p, a, b);
    float glow = fbm(p * 1.1 + float2(t * .012, -t * .009));
    col = lerp(col + lerp(a, c, p.x / ratio) * glow * .16, lerp(col, lerp(a, c, p.x / ratio), glow * .35), light);
    // Three depths of lights; near ones are large, soft and slow to notice.
    for (int L = 0; L < 3; L++) {
        float n = L == 0 ? 11 : L == 1 ? 6 : 3.1;
        float2 g = p * n + float2(t * (.05 + L * .012), -t * (.075 - L * .017)) + L * 13.7;
        float2 cell = floor(g);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            float2 id = cell + float2(x, y);
            float h = hash(id + L * 57), h2 = hash(id * 1.7 + 11.3 + L);
            float2 at = id + .5 + .33 * float2(sin(t * (.10 + h * .16) + h * 40), cos(t * (.09 + h2 * .15) + h2 * 40));
            float r = (.05 + .17 * h2) * (L == 0 ? .45 : L == 1 ? .9 : 1.25);
            float d = length(g - at);
            float edge = L == 0 ? r * .6 : r * (.30 + .35 * h);
            float disc = smoothstep(r, r - edge, d) * (.75 + .25 * smoothstep(0, r, d));
            float3 tint = h < .34 ? a : h < .67 ? b : c;
            float beat = .52 + .48 * sin(t * (.22 + h * .3) + h2 * 60);
            float s = disc * beat * step(.30, h2) * (L == 0 ? .75 : L == 1 ? .30 : .13);
            col = lerp(col + lerp(tint, 1, .15) * s, lerp(col, lerp(tint, 1, .2), s * .8), light);
        }
    }
    return col;
}

float3 mist(float2 p, float3 a, float3 b, float3 c) {
    // Large colours melting into each other, like ink in water.
    float ratio = size.x / size.y;
    float w = t * .05;
    float2 q = p + .22 * float2(fbm(p * 1.3 + w) - .5, fbm(p * 1.3 - w + 8) - .5) * 2;
    float2 pa = float2(ratio * (.22 + .13 * sin(w * 1.1)), .25 + .17 * cos(w * .9));
    float2 pb = float2(ratio * (.78 + .12 * cos(w * .8)), .35 + .20 * sin(w * 1.2));
    float2 pc = float2(ratio * (.50 + .22 * sin(w * .7 + 2)), .88 + .12 * cos(w + 1));
    float wa = exp(-dot(q - pa, q - pa) * 2.6), wb = exp(-dot(q - pb, q - pb) * 2.4), wc = exp(-dot(q - pc, q - pc) * 2.6);
    float3 mix_ = (a * wa + b * wb + c * wc) / (wa + wb + wc + .02);
    float body = saturate(wa + wb + wc);
    float3 night = mix_ * (.12 + .50 * body);
    float3 day = lerp(1, mix_, .30 + .32 * body);
    return lerp(night, day, light);
}

float4 ps(float4 at : SV_Position) : SV_Target {
    float2 p = at.xy / size.y;
    float3 a = toLinear(A.rgb), b = toLinear(B.rgb), c = toLinear(C.rgb);
#if SCENE == 0
    float3 col = aurora(p, a, b, c);
#elif SCENE == 1
    float3 col = silk(p, a, b, c);
#elif SCENE == 2
    float3 col = waves(p, a, b, c);
#elif SCENE == 3
    float3 col = drift(p, a, b, c);
#else
    float3 col = mist(p, a, b, c);
#endif
    // Bright parts roll off instead of clipping.
    col = max(col, 0);
    col = col / (1 + max(max(col.r, max(col.g, col.b)) - .8, 0));
    col = pow(col, 1 / 2.2);
    // A grain finer than one step of colour: no bands in the dark.
    float g = hash(at.xy + 1.7) + hash(at.xy + 91.3) - 1;
    return float4(saturate(col + g / 255), 1);
}
