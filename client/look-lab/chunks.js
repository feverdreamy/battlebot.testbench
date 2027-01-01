// Three changes to how three.js lights things. They hold for every material that the renderer of a room draws, so robots and
// parts stand in the light of the room without knowing about it:
//   1. shadows whose edge gets softer the further away the thing is that throws them
//   2. soft light comes from the light map or the probes; the picture of the room only gives reflections, moved to where the
//      surface is and dimmed as much as that place is darker than the spot where the picture was taken
//   3. corners and gaps get less soft light (the AO picture made before the main one), tinted by what is in them
import { ShaderChunk } from 'three';

// numbers the shadow code needs. The page's lights are made with the same ones.
export const SHADOW = { spotNear: 0.35, spotFar: 6.5 };

const SOFT_SHADOW = /* glsl */`
#else // SHADOWMAP_TYPE_BASIC
  uniform float uJitter;                                       // changes every picture, so that the grain averages out
  vec2 shadowDisk( int k, int n, float turn ) {
    float r = sqrt( ( float( k ) + 0.5 ) / float( n ) ), a = float( k ) * 2.399963229728653 + turn; return vec2( cos( a ), sin( a ) ) * r;
  }
  float spotDepth( float d ) {
    return ${(SHADOW.spotNear * SHADOW.spotFar).toFixed(4)} / ( ${SHADOW.spotFar.toFixed(4)} - d * ${(SHADOW.spotFar - SHADOW.spotNear).toFixed(4)} );
  }
  // shadowRadius > 0: the sun, width of the edge (in the map) per unit of depth. < 0: a lamp, its size over twice the width of its cone
  float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
    vec3 c = shadowCoord.xyz / shadowCoord.w; c.z += shadowBias;
    if ( c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0 ) return shadowRadius > 0.0 ? 0.0 : 1.0;
    float turn = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy + 5.588238 * uJitter, vec2( 0.06711056, 0.00583715 ) ) ) ), here = shadowRadius > 0.0 ? c.z : spotDepth( c.z ), reach = shadowRadius > 0.0 ? shadowRadius * 0.45 : 0.02, sum = 0.0, count = 0.0;
    reach = max( reach, 3.0 / shadowMapSize.x );
    // looks for what is in the way: close by first (small things just above the surface), then further out (rafters)
    for ( int k = 0; k < 22; k ++ ) {
      if ( k == 9 && count > 0.0 ) break;
      float d = textureLod( shadowMap, c.xy + ( k < 9 ? shadowDisk( k, 9, turn ) * reach * 0.17 : shadowDisk( k - 9, 13, turn ) * reach ), 0.0 ).r;
      if ( d < c.z ) { sum += shadowRadius > 0.0 ? d : spotDepth( d ); count += 1.0; }
    }
    if ( count == 0.0 ) return 1.0;
    float front = sum / count, wide = shadowRadius > 0.0 ? ( here - front ) * shadowRadius : ( here - front ) / ( front * here ) * - shadowRadius, lit = 0.0;
    wide = clamp( wide, 1.1 / shadowMapSize.x, reach );
    for ( int k = 0; k < 24; k ++ ) lit += step( c.z, textureLod( shadowMap, c.xy + shadowDisk( k, 24, turn ) * wide, 0.0 ).r );
    return mix( 1.0, lit / 24.0, shadowIntensity );
  }
#endif
#if NUM_SUN_LIGHT_SHADOWS > 0`;

const ROOM_HEAD = /* glsl */`
#ifdef USE_ENVMAP
  uniform sampler2D tAO; uniform vec3 uCapture, uRoomLo, uRoomHi; uniform vec4 uAO;   // uAO: on, 1 / width, 1 / height, strength
  vec3 roomPlace() { return ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz; }
  vec3 roomWay( vec3 way ) {                                  // a mirror here sees the walls from here, not from where the picture was taken
    vec3 p = roomPlace(), a = ( uRoomHi - p ) / way, b = ( uRoomLo - p ) / way, far = max( a, b ); float t = min( min( far.x, far.y ), far.z );
    return normalize( p + way * max( t, 0.5 ) - uCapture );
  }
  float roomLuma( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
  // bare metal in a warm room looks like wood unless its reflections are kept a little cooler
  vec3 cool( vec3 c ) { return mix( roomLuma( c ) * vec3( 0.96, 1.0, 1.05 ), c, 0.45 ); }
  vec3 shade( float ao, vec3 albedo ) {
    vec3 a = 2.0404 * albedo - 0.3324, b = - 4.7951 * albedo + 0.6417, c = 2.7552 * albedo + 0.6903;
    return max( vec3( ao ), ( ( ao * a + b ) * ao + c ) * ao );
  }
#endif
#ifdef USE_ANISOTROPY`;

const ROOM_MAPS = /* glsl */`
#if defined( RE_IndirectDiffuse )
  #ifdef USE_LIGHTMAP
    vec3 baked = texture2D( lightMap, vLightMapUv ).rgb;
    baked = max( baked * ROOM_SHADE.a + ROOM_SHADE.rgb, baked * 0.10 ); irradiance += baked * ROOM_LIGHT * RELIEF + ROOM_FILL;
  #endif
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  {
    float open = uAO.x > 0.5 ? mix( 1.0, texture2D( tAO, gl_FragCoord.xy * uAO.yz ).r, uAO.w ) : 1.0;
    float fit = clamp( roomLuma( irradiance ) / max( roomLuma( getIBLIrradiance( geometryNormal ) ), 0.02 ), 0.0, 1.6 );
    float gloss = clamp( pow( saturate( dot( geometryNormal, geometryViewDir ) ) + open, exp2( - 16.0 * material.roughness - 1.0 ) ) - 1.0 + open, 0.0, 1.0 );
    #ifdef USE_ANISOTROPY
      radiance += cool( getIBLAnisotropyRadiance( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy ) ) * fit * gloss * METAL_GAIN;
    #else
      radiance += cool( getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) ) * fit * gloss * METAL_GAIN;
    #endif
    #ifdef USE_CLEARCOAT
      clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness ) * fit * open;
    #endif
    #ifdef USE_LIGHTMAP
      // The light map also holds the lamps, which do not know about a robot that was put on the bench later: so its shade is deeper
      // Where the shade of what stands there is known already, only the small gaps are left to do
      float known = smoothstep( 1.0, 0.86, ROOM_SHADE.a );      // softly: a hard edge shows as streaks under a plate that is held over the bench
      irradiance *= mix( mix( shade( open, material.diffuseColor ), vec3( open * open ), 0.55 ), vec3( sqrt( open ) ), known );
    #else
      irradiance *= shade( open, material.diffuseColor );
    #endif
  }
#endif
`;

// The texts as they come from three.js, with the changes. Only the renderer of a room gets them (own-texts.js)
let texts = null;
export function roomTexts() {
  if (texts) return texts;
  const out = {}, swap = (name, from, to) => {
    const text = out[name] ?? ShaderChunk[name];
    if (!text.includes(from)) throw new Error(`three.js has changed: ${name} no longer holds "${from.slice(0, 50)}"`);
    out[name] = text.replaceAll(from, to);
  };
  const text = ShaderChunk.shadowmap_pars_fragment, from = text.lastIndexOf('#else', text.lastIndexOf('float getShadow( sampler2D shadowMap')), to = text.indexOf('#if NUM_SUN_LIGHT_SHADOWS > 0', from);
  if (from < 0 || to < 0) throw new Error('three.js has changed: no basic shadows');
  out.shadowmap_pars_fragment = text.slice(0, from) + SOFT_SHADOW + text.slice(to + '#if NUM_SUN_LIGHT_SHADOWS > 0'.length);
  out.envmap_physical_pars_fragment = ShaderChunk.envmap_physical_pars_fragment.replace('#ifdef USE_ANISOTROPY', ROOM_HEAD);
  swap('envmap_physical_pars_fragment', 'envMapRotation * reflectVec', 'envMapRotation * roomWay( reflectVec )');
  // whoever rides in the lift is above or below the probes for a moment: the nearest ones will do
  swap('lightprobes_pars_fragment', 'vec3 margin = spacing * 0.01;', 'vec3 margin = spacing * 0.01 + vec3( 0.0, 0.0, 1.35 );');
  swap('lights_fragment_begin', '#if NUM_LIGHT_PROBE_GRIDS > 0', '#if NUM_LIGHT_PROBE_GRIDS > 0 && ! defined( USE_LIGHTMAP )');
  out.lights_fragment_maps = '#ifndef RELIEF\n#define RELIEF 1.0\n#define ROOM_LIGHT 1.0\n#define ROOM_SHADE vec4( 0.0, 0.0, 0.0, 1.0 )\n#define ROOM_FILL 0.0\n#endif\n#define METAL_GAIN ( 1.0 + 0.6 * smoothstep( 0.6, 1.0, material.metalness ) )\n' + ROOM_MAPS;
  return (texts = out);
}
