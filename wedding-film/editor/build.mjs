// 편집기를 HTML 파일 하나로 묶는다.
//   node build.mjs                         -> 식전영상_편집기.html (빈 템플릿)
//   node build.mjs 미디어폴더 프로젝트.json 출력.html  -> 사진·음악까지 담긴 개인용 파일(공개 저장소에 올리지 말 것)
import { build } from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
const R = import.meta.dirname, rd = f => fs.readFileSync(path.join(R, f)), [dir, proj, outF] = process.argv.slice(2);
const js = (await build({ stdin: { contents: rd('src/app.js').toString().replaceAll('./engine.js', './src/engine.js').replaceAll('./export.js', './src/export.js'), resolveDir: R }, bundle: true, minify: true, format: 'iife', write: false, target: 'es2022', charset: 'utf8', legalComments: 'none', banner: { js: 'var TITLE_DATA=' + rd('src/title-data.js').toString().match(/=(.*);/s)[1] + ';' } })).outputFiles[0].text;
const font = (f, r) => `@font-face{font-family:FilmSerif;font-weight:700;src:url(data:font/woff2;base64,${rd('fonts/' + f).toString('base64')}) format("woff2");unicode-range:${r}}`;
let emb = 'null';
if (dir) { const T = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', mp3: 'audio/mpeg' }, files = fs.readdirSync(dir).filter(f => T[f.split('.').pop()]).map(f => ({ name: f, type: T[f.split('.').pop()], data: fs.readFileSync(path.join(dir, f)).toString('base64') })), project = JSON.parse(fs.readFileSync(proj)); emb = JSON.stringify({ id: createHash('sha1').update(JSON.stringify([project, files])).digest('hex').slice(0, 10), project, files }); }
const parts = { '/*FONTS*/': font('gowun-batang-latin-700-normal.woff2', 'U+0-2FF,U+2000-206F') + font('gowun-batang-korean-700-normal.woff2', 'U+1100-11FF,U+3000-303F,U+3130-318F,U+AC00-D7AF,U+FF00-FFEF'), '/*CSS*/': rd('src/style.css').toString(), '/*EMBED*/': emb.replaceAll('<', '\\u003c'), '/*JS*/': js.replaceAll('</script', '<\\/script') };
const html = rd('src/index.html').toString().replace(/\/\*(FONTS|CSS|EMBED|JS)\*\//g, m => parts[m]); const out = outF || path.join(R, '식전영상_편집기.html'); fs.writeFileSync(out, html); console.log(out, (html.length / 1048576).toFixed(1) + 'MB');
