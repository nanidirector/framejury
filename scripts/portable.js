// A single offline HTML artifact of the Pages edition, useful in an interview.
import { build } from 'vite'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const result = await build({
  mode: 'pages',
  base: './',
  build: {
    write: false,
    assetsInlineLimit: 500000,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
const js = result.output.find((x) => x.type === 'chunk').code
const css = result.output.find((x) => x.fileName.endsWith('.css')).source
const licenses = [
  '@fontsource-variable/dm-sans',
  '@fontsource/ibm-plex-mono',
  'react',
  'react-dom',
  'lucide-react',
  'jszip',
].map((name) => {
  const filename = name === 'jszip' ? 'LICENSE.markdown' : 'LICENSE'
  return readFileSync('node_modules/' + name + '/' + filename, 'utf8')
})
let html = readFileSync('index.html', 'utf8').replace(
  '</head>',
  () => '<style>' + css + '</style></head>',
)
html = html.replace(
  /<script.*?<\/script>/,
  () => '<script type="module">' + js.replaceAll('</script', '<\\/script') + '</script>',
)
mkdirSync('portable', { recursive: true })
writeFileSync(
  'portable/Framejury-Demo.html',
  html + '\n<!-- ' + licenses.join('\n').replaceAll('--', '—') + ' -->',
)
