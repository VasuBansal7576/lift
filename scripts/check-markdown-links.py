#!/usr/bin/env python3
"""Check local Markdown links and GitHub heading fragments without network access."""
import json
from pathlib import Path
import re
import sys
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
REPOSITORY = 'https://github.com/VasuBansal7576/lift/'


def prose(text):
    return re.sub(r'^(`{3,}|~{3,})[^\n]*\n.*?^\1[^\n]*$', '', text, flags=re.M | re.S)


def anchors(path):
    text = path.read_text(errors='replace')
    found = set(re.findall(r'\b(?:id|name)=[\"\']([^\"\']+)', text))
    if path.suffix.lower() != '.md':
        return found
    counts = {}
    for line in prose(text).splitlines():
        match = re.match(r'^ {0,3}#{1,6}\s+(.*?)\s*#*\s*$', line)
        if not match:
            continue
        title = re.sub(r'<[^>]+>', '', match[1])
        title = re.sub(r'!?\[([^\]]+)\]\([^)]*\)', r'\1', title)
        slug = ''.join(c for c in title.lower() if c.isalnum() or c in '_- ')
        slug = slug.replace(' ', '-')
        count = counts.get(slug, 0)
        counts[slug] = count + 1
        found.add(slug if count == 0 else f'{slug}-{count}')
    return found


def destinations(text):
    """Inline links/images, reference links, and HTML href/src attributes."""
    text = prose(text)
    definitions = dict((m[1].strip().lower(), m[2]) for m in re.finditer(
        r'^ {0,3}\[([^\]]+)\]:\s*<?([^\s>]+)>?', text, re.M))
    for m in re.finditer(r'!?\[[^\]\n]*(?:\][^\[\]\n]*)?\]\(', text):
        start = m.end()
        depth = 1
        end = start
        while end < len(text) and depth:
            if text[end] == '(' and (end == 0 or text[end - 1] != '\\'):
                depth += 1
            elif text[end] == ')' and (end == 0 or text[end - 1] != '\\'):
                depth -= 1
            end += 1
        value = text[start:end - 1].strip()
        value = value[1:value.index('>')] if value.startswith('<') and '>' in value else re.split(r'\s+[\"\']', value)[0]
        if value:
            yield value
    for m in re.finditer(r'!?\[([^\]\n]+)\](?:\[([^\]\n]*)\])?', text):
        if text[m.end():].startswith(':'):
            continue  # A reference definition is not a use of that reference.
        key = (m[2] or m[1]).strip().lower()
        if key in definitions:
            yield definitions[key]
    for m in re.finditer(r'https://github\.com/VasuBansal7576/lift(?:/[^\s<>\"\')]*|#[^\s<>\"\')]*)?', text):
        if m.start() == 0 or text[m.start() - 1] not in '(\"\'':
            yield m[0].rstrip('.,;')
    for m in re.finditer(r'\b(?:href|src)=[\"\']([^\"\']+)', text):
        yield m[1]


def main():
    files = sorted(p for p in ROOT.rglob('*.md') if not any(
        part in ('node_modules', '.git', '.hyperframes', 'artifacts', 'dist', 'test-results') for part in p.relative_to(ROOT).parts))
    errors = []
    checked = 0
    cache = {}
    for source in files:
        for destination in destinations(source.read_text()):
            # A same-repository main link is also an internal link.
            for prefix in (REPOSITORY + 'blob/main/', REPOSITORY + 'tree/main/'):
                if destination.startswith(prefix):
                    destination = '/' + destination[len(prefix):]
            if destination.startswith(REPOSITORY.rstrip('/') + '#'):
                destination = '/README.md' + destination[len(REPOSITORY.rstrip('/')):]
            if destination.startswith(REPOSITORY + '#'):
                destination = '/README.md' + destination[len(REPOSITORY):]
            url = urlsplit(destination)
            if url.scheme or url.netloc:
                continue
            checked += 1
            pathname = unquote(url.path)
            target = ROOT / pathname.lstrip('/') if pathname.startswith('/') else source.parent / pathname
            if not pathname:
                target = source
            target = target.resolve()
            if not target.exists():
                errors.append({'source': str(source.relative_to(ROOT)), 'link': destination, 'error': 'missing file'})
            elif url.fragment and target.is_file() and target.suffix.lower() in ('.md', '.html'):
                if target not in cache:
                    cache[target] = anchors(target)
                if unquote(url.fragment) not in cache[target]:
                    errors.append({'source': str(source.relative_to(ROOT)), 'link': destination, 'error': 'missing fragment'})
    result = {'markdown_files': len(files), 'internal_links_checked': checked, 'broken_internal_links': len(errors), 'errors': errors}
    print(json.dumps(result, indent=2))
    return bool(errors)


if __name__ == '__main__':
    sys.exit(main())
