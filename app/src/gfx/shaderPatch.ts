// Global lighting-pipeline patch (GFX layer). Imported once, before any material is compiled.
//
// three.js lights every MeshStandard/Physical/Phong/Lambert material through a few shared GLSL chunks. We extend those
// chunks so EVERY lit material in the scene (ours and the other modules') gets, with no per-material work:
//   1. a two-cascade sun shadow  — directional light #0 is the sun with a tight, sharp shadow map over the house; light #1
//      carries a coarse map over the whole neighbourhood and is blended in outside the near cascade;
//   2. sky visibility            — light #2 looks straight down; its shadow map tells whether a point has a roof above it.
//      Under a roof the sky (image-based) light is attenuated and a soft bounce fill (the hemisphere light) takes over,
//      so interiors read as daylit rooms rather than as outdoors, and roofed porches / parking sit in believable shade.
// Lights #1 and #2 are black: they exist only for their shadow maps. Everything degrades to stock three.js behaviour when
// the three shadow-casting directional lights are not present (e.g. shadows disabled).
import * as THREE from 'three';

/** [0] = (enabled, indoor sky-diffuse factor, indoor sky-specular factor, hemisphere weight outdoors); [1] = (lamp count, camera outdoors 0..1, glass tint scale, daylight 0..1) */
export const gfxParams = [new THREE.Vector4(1, 0.3, 0.3, 0), new THREE.Vector4(0, 1, 1, 0)];

/**
 * Lamps: up to GFX_MAX_LAMPS small unshadowed lights (ceiling fittings, wall washers, soffit downlights) evaluated in one
 * loop that skips a lamp as soon as the fragment is out of its range — dozens of fittings cost next to nothing, and
 * switching them on/off never recompiles a shader.  A[i] = (world x, y, z, range m);  B[i] = (r, g, b, kind) with
 * kind 0 = omni, 1 = pointing down, 2 = pointing up (cone), +4 = lights roofed-over surfaces only (interior fittings).
 */
export const GFX_MAX_LAMPS = 64;
export const gfxLampA = Array.from({ length: GFX_MAX_LAMPS }, () => new THREE.Vector4());
export const gfxLampB = Array.from({ length: GFX_MAX_LAMPS }, () => new THREE.Vector4());

let done = false;
export function installLightingPatch() {
  if (done) return;
  done = true;
  const C = THREE.ShaderChunk as Record<string, string>;
  const rep = (chunk: string, find: string, to: string) => {
    if (!C[chunk].includes(find)) { console.warn(`[gfx] shader patch: anchor not found in ${chunk}`); return false; }
    C[chunk] = C[chunk].replace(find, to);
    return true;
  };

  // --- shared uniforms (array-wrapped so every material's cloned uniforms keep pointing at the same vectors)
  for (const id of ['standard', 'physical', 'phong', 'lambert', 'toon'] as const) {
    const u = THREE.ShaderLib[id].uniforms as Record<string, THREE.IUniform>;
    u.gfxP = { value: gfxParams };
    u.gfxLA = { value: gfxLampA };
    u.gfxLB = { value: gfxLampB };
  }
  C.lights_pars_begin += /* glsl */ `
#define GFX_UNIFORMS
#define GFX_MAX_LAMPS ${GFX_MAX_LAMPS}
uniform vec4 gfxP[ 2 ];
uniform vec4 gfxLA[ GFX_MAX_LAMPS ];
uniform vec4 gfxLB[ GFX_MAX_LAMPS ];
`;

  // --- helpers (need getShadow, so they live after the stock shadow functions)
  C.shadowmap_pars_fragment += /* glsl */ `
#if defined( USE_SHADOWMAP ) && defined( GFX_UNIFORMS ) && ( NUM_DIR_LIGHT_SHADOWS >= 3 )
	#define GFX_CSM
	float gfxSunShadow() {
		vec4 c0 = vDirectionalShadowCoord[ 0 ];
		vec2 e = abs( c0.xy / c0.w - 0.5 ) * 2.0;
		float wNear = 1.0 - smoothstep( 0.88, 0.98, max( e.x, e.y ) );
		float s = 1.0;
		if ( wNear > 0.0 ) s = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, c0 );
		if ( wNear < 1.0 ) {
			float f = getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] );
			s = mix( f, s, wNear );
		}
		return s;
	}
	// roof-above test: a 2×2 bilinear compare is plenty (the result only blends ambient light) and costs 4 fetches
	float gfxSkyVisibility() {
		vec4 c = vDirectionalShadowCoord[ 2 ];
		c.xyz /= c.w;
		c.z += directionalLightShadows[ 2 ].shadowBias;
		if ( c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0 ) return 1.0;
		vec2 size = directionalLightShadows[ 2 ].shadowMapSize;
		vec2 st = c.xy * size - 0.5;
		vec2 f = fract( st );
		vec2 uv = ( floor( st ) + 0.5 ) / size;
		vec2 t = 1.0 / size;
		float a = texture2DCompare( directionalShadowMap[ 2 ], uv, c.z );
		float b = texture2DCompare( directionalShadowMap[ 2 ], uv + vec2( t.x, 0.0 ), c.z );
		float d = texture2DCompare( directionalShadowMap[ 2 ], uv + vec2( 0.0, t.y ), c.z );
		float e = texture2DCompare( directionalShadowMap[ 2 ], uv + t, c.z );
		return mix( mix( a, b, f.x ), mix( d, e, f.x ), f.y );
	}
#endif
`;

  // --- direct light loop
  rep('lights_fragment_begin', 'IncidentLight directLight;', 'IncidentLight directLight;\nfloat gfxSky = 1.0;');
  // the stock body of the directional-light loop: shadow lookup + RE_Direct (sliced out of the chunk itself)
  const src = C.lights_fragment_begin;
  const a0 = src.indexOf('#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )');
  const reDirect = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const a1 = a0 < 0 ? -1 : src.indexOf(reDirect, a0);
  const stockDir = a1 < 0 ? '\u0000' : src.slice(a0, a1 + reDirect.length);
  rep('lights_fragment_begin', stockDir, /* glsl */ `#if defined( GFX_CSM ) && ( UNROLLED_LOOP_INDEX == 0 )
		if ( receiveShadow ) directLight.color *= gfxSunShadow();
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		#elif defined( GFX_CSM ) && ( UNROLLED_LOOP_INDEX == 1 )
		#elif defined( GFX_CSM ) && ( UNROLLED_LOOP_INDEX == 2 )
		gfxSky = mix( 1.0, gfxSkyVisibility(), gfxP[ 0 ].x );
		#else
		${stockDir}
		#endif`);

  // --- lamps (after the directional loop, so gfxSky is known)
  rep('lights_fragment_begin', '#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )', /* glsl */ `#if defined( GFX_UNIFORMS ) && defined( RE_Direct )
	{
		int gfxN = int( gfxP[ 1 ].x );
		if ( gfxN > 0 ) {
			vec3 gfxWorld = cameraPosition + geometryPosition * mat3( viewMatrix );
			for ( int gi = 0; gi < GFX_MAX_LAMPS; gi ++ ) {
				if ( gi >= gfxN ) break;
				vec4 gfxA = gfxLA[ gi ];
				vec3 gfxV = gfxA.xyz - gfxWorld;
				float gfxD2 = dot( gfxV, gfxV );
				if ( gfxD2 > gfxA.w * gfxA.w ) continue;
				vec4 gfxB = gfxLB[ gi ];
				float gfxKind = gfxB.w;
				float gfxW = 1.0;
				if ( gfxKind > 3.5 ) { gfxW = 1.0 - gfxSky; gfxKind -= 4.0; }
				float gfxDist = sqrt( gfxD2 );
				vec3 gfxDir = gfxV / max( gfxDist, 1e-4 );
				if ( gfxKind > 1.5 ) gfxW *= smoothstep( 0.55, 0.93, - gfxDir.y );
				else if ( gfxKind > 0.5 ) gfxW *= smoothstep( 0.55, 0.93, gfxDir.y );
				gfxW *= getDistanceAttenuation( gfxDist, gfxA.w, 2.0 );
				if ( gfxW > 0.0 ) {
					directLight.color = gfxB.rgb * gfxW;
					directLight.direction = normalize( mat3( viewMatrix ) * gfxDir );
					directLight.visible = true;
					RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
				}
			}
		}
	}
#endif

#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )`);

  // --- keep radiance finite: a sun glint on a mirror-smooth surface overflows the half-float buffer, and one Inf/NaN
  //     pixel turns into black blocks once bloom blurs it
  C.opaque_fragment += /* glsl */ `
gl_FragColor.rgb = clamp( gl_FragColor.rgb, vec3( 0.0 ), vec3( 40.0 ) );
`;

  // --- bounce fill: the hemisphere light only counts where the sky is hidden
  rep('lights_fragment_begin',
    'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );',
    /* glsl */ `#ifdef GFX_UNIFORMS
			irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal ) * mix( 1.0, gfxP[ 0 ].w, gfxSky * gfxP[ 0 ].x );
			#else
			irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );
			#endif`);

  // --- image-based (sky) light is attenuated under a roof
  C.lights_fragment_maps += /* glsl */ `
#ifdef GFX_UNIFORMS
	#if defined( RE_IndirectDiffuse )
		iblIrradiance *= mix( gfxP[ 0 ].y, 1.0, gfxSky );
	#endif
	#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
		radiance *= mix( gfxP[ 0 ].z, 1.0, gfxSky );
		clearcoatRadiance *= mix( gfxP[ 0 ].z, 1.0, gfxSky );
	#endif
#endif
`;
}

installLightingPatch();
