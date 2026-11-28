"""Build khaleeq-app.html: the whole app in one file (for sharing / opening without a server)."""
css = open('styles.css', encoding='utf-8').read()
html = open('index.html', encoding='utf-8').read()
def js(name):
    return '<script>\n' + open(name, encoding='utf-8').read().replace('</script', '<\\/script') + '</script>'
html = html.replace('<link rel="stylesheet" href="styles.css">', '<style>\n' + css + '</style>')
html = html.replace('<script src="vendor/supabase.js"></script>', js('vendor/supabase.js'))
html = html.replace('<script src="i18n.js"></script>', js('i18n.js'))
html = html.replace('<script src="app.js"></script>', js('app.js'))
for tag in ['  <link rel="manifest" href="manifest.webmanifest">\n', '  <link rel="icon" href="icon-192.png">\n', '  <link rel="apple-touch-icon" href="icon-192.png">\n']:
    html = html.replace(tag, '')
open('khaleeq-app.html', 'w', encoding='utf-8').write(html)
print('built khaleeq-app.html', len(html), 'bytes')
