import { execFileSync } from 'node:child_process';

const [film,gif] = process.argv.slice(2);
if (!film || !gif) throw Error('Usage: node scripts/showcase/teaser.mjs film.mp4 preview.gif [--compare | --launch]');
const comparison=process.argv.includes('--compare');
const launch=process.argv.includes('--launch');
const excerpts = launch
  ? [[.5,1.76],[3.01,4.73],[8.66,9.63],[10.82,11.91],[13.61,15.27],[16.53,17.94],[19.74,20.58],
    [23.61,24.7],[27.54,28.76],[30.59,32.43],[33.21,34.13],[37.07,38.82],[40.12,41.58],
    [46.16,47.03],[48.46,50.59],[52.48,54.27]]
  : comparison
  ? [[.48,2.75],[6.22,7.52],[8.89,10.28],[12.35,14.56],[18.64,19.75],[20.32,21.86],[23.37,25.58],[29.57,31.44],[32.5,35.78],[36.85,38.47]]
  : [[.42,2.45],[5.17,7.75],[9.23,10.83],[15.86,18.7],[20.36,22.86],[33.25,34.78],[55.3,56.84],[58.07,60.96]];
const select = excerpts.map(([start,end])=>'between(t,'+start+','+end+')').join('+');
const graph = "select='"+select+"',setpts=N/30/TB,fps="+(launch?8:9)+",scale="+(launch?864:912)+":-2:flags=lanczos,split[a][b];"+
  '[a]palettegen=max_colors=192:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle';
execFileSync(process.env.FFMPEG || 'ffmpeg',['-loglevel','error','-y','-i',film,'-filter_complex_threads','2',
  '-filter_complex',graph,'-loop','0',gif],{stdio:'inherit'});
