// One GLTFLoader setup for the site: the 3D assets are meshopt-compressed (EXT_meshopt_compression).
// Their pictures are shared files (assets\tex\<hash>.jpg, written by dev\tools\share_textures.py): a picture named by
// several models is fetched and decoded once for the whole site, and each model's texture is a copy of that one
// (three.js puts a picture on the card once for all its copies with the same settings). Before, every model carried its
// own copy inside it: 133.7 MB of pictures that were 39.9 MB of different ones.
// On a machine short of memory each picture is drawn down to the tier's size as it is read (texcap.js).
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LoaderUtils } from 'three';
import { MeshoptDecoder } from '../vendor/meshopt/meshopt_decoder.mjs';
import { capBitmap } from './texcap.js';
import { keep } from './pictures.js';
import { span, timed } from './loadreport.js';

const SHARED = new Map();                 // the picture's full address -> the first model's promise of its texture
// (how three's model loader decodes a picture - its ImageBitmapLoader: the alpha not multiplied in, the colours not
// converted - and so how pictures.js decodes one again, once its decoded copy has been let go: the same to the pixel)
const DECODE = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

class SharedPictures {
  constructor(parser) {
    this.name = 'SITE_shared_pictures';
    const own = parser.loadImageSource.bind(parser);
    parser.loadImageSource = (i, loader) => {
      const def = parser.json.images?.[i];
      if (parser.sourceCache[i] !== undefined) return own(i, loader);
      // (a picture inside the model itself: the model's own, capped as the shared ones are - and its bytes kept, the
      // file's own few MB, so its decoded copy can be let go and decoded again from them: pictures.js)
      if (!def?.uri || def.uri.startsWith('data:')) {
        const bytes = def?.bufferView === undefined ? null : parser.getDependency('bufferView', def.bufferView)
          .then((bv) => new Blob([bv], { type: def.mimeType })).catch(() => null);
        const q = own(i, loader).then(capBitmap).then(async (t) => {
          const b = bytes ? await bytes : null;
          if (b) keep(t, { bytes: b, opts: DECODE, cap: true });
          else if (def?.uri) keep(t, { url: def.uri, opts: DECODE, cap: true });
          return t;
        });
        parser.sourceCache[i] = q; return q;
      }
      const url = LoaderUtils.resolveURL(def.uri, parser.options.path);
      let p = SHARED.get(url);
      // (the capped promise is the one every later asker waits on, the parser's own cache included: none of them sees
      // the picture before it is its final size)
      // (and its decoded copy let go once the card has it, or nothing has sent it up a while: pictures.js)
      if (!p) {
        p = own(i, loader).then(capBitmap).then((t) => keep(t, { url, opts: DECODE, cap: true }));
        parser.sourceCache[i] = p; SHARED.set(url, p); p.catch(() => SHARED.delete(url)); return p;
      }
      const mine = p.then((t) => t.clone());
      parser.sourceCache[i] = mine;
      return mine;
    };
  }
}

// (the meshes' decoding off the page's own thread, in a few workers: a city's 27 MB of plain boxes or a tile of houses
// had been decoded in the frame it came in)
try { MeshoptDecoder.useWorkers?.(Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2))); } catch { /* (decoded here, then) */ }

// (each model's reading timed for the load's report, loadreport.js: the page's own thread while the parse runs, and the
// wait from the file to the model ready - its meshes decoded in the workers, its pictures in - which overlaps model to model)
export const gltfLoader = () => {
  const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register((parser) => new SharedPictures(parser));
  const parse = L.parse.bind(L);
  L.parse = (data, path, onLoad, onError) => {
    const waited = span('models: file to ready (waiting, overlapped)');
    return timed('models: parse (thread)', () => parse(data, path, (g) => { waited(); onLoad(g); }, (e) => { waited(); onError?.(e); }));
  };
  return L;
};
