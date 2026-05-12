"""
Book Reader Web Application
Server Flask per gestire libreria digitale con supporto EPUB e PDF
Stile Apple Books - Localhost:5010
"""

from flask import Flask, render_template, jsonify, request, send_file, send_from_directory
from flask_cors import CORS
import os
import json
import hashlib
from pathlib import Path
from datetime import datetime
import mimetypes
import zipfile
import xml.etree.ElementTree as ET
from PIL import Image
import io
import PyPDF2

app = Flask(__name__)
CORS(app)

# Configurazione
BOOKS_FOLDER = os.path.join(os.getcwd(), 'books')
METADATA_FILE = os.path.join(os.getcwd(), 'metadata.json')
COVERS_FOLDER = os.path.join(os.getcwd(), 'covers')
READING_STATE_FILE = os.path.join(os.getcwd(), 'reading_state.json')

# Crea le cartelle necessarie
os.makedirs(BOOKS_FOLDER, exist_ok=True)
os.makedirs(COVERS_FOLDER, exist_ok=True)


def load_metadata():
    """Carica i metadati salvati"""
    if os.path.exists(METADATA_FILE):
        with open(METADATA_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    return {}


def save_metadata(metadata):
    """Salva i metadati"""
    with open(METADATA_FILE, 'w', encoding='utf-8') as f:
        json.dump(metadata, f, indent=2, ensure_ascii=False)


def load_reading_state():
    """Carica lo stato di lettura"""
    if os.path.exists(READING_STATE_FILE):
        with open(READING_STATE_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    return {}


def save_reading_state(state):
    """Salva lo stato di lettura"""
    with open(READING_STATE_FILE, 'w', encoding='utf-8') as f:
        json.dump(state, f, indent=2, ensure_ascii=False)


def get_file_hash(filepath):
    """Genera hash univoco per il file"""
    return hashlib.md5(filepath.encode()).hexdigest()


def extract_epub_metadata(epub_path):
    """Estrae metadati da file EPUB"""
    try:
        with zipfile.ZipFile(epub_path, 'r') as zip_ref:
            # Cerca il file content.opf
            namelist = zip_ref.namelist()
            opf_file = None

            for name in namelist:
                if name.endswith('.opf'):
                    opf_file = name
                    break

            if not opf_file:
                return None

            # Leggi e parsa il file OPF
            opf_content = zip_ref.read(opf_file)
            root = ET.fromstring(opf_content)

            # Namespace per EPUB
            ns = {
                'opf': 'http://www.idpf.org/2007/opf',
                'dc': 'http://purl.org/dc/elements/1.1/'
            }

            metadata = {}
            metadata['title'] = root.find('.//dc:title', ns).text if root.find('.//dc:title', ns) is not None else 'Sconosciuto'
            metadata['author'] = root.find('.//dc:creator', ns).text if root.find('.//dc:creator', ns) is not None else 'Autore Sconosciuto'
            metadata['description'] = root.find('.//dc:description', ns).text if root.find('.//dc:description', ns) is not None else ''

            # Cerca la copertina
            cover_id = None
            for meta in root.findall('.//opf:meta[@name="cover"]', ns):
                cover_id = meta.get('content')
                break

            if cover_id:
                # Trova il file della copertina
                for item in root.findall('.//opf:item', ns):
                    if item.get('id') == cover_id:
                        cover_href = item.get('href')
                        # Estrai la copertina
                        opf_dir = os.path.dirname(opf_file)
                        cover_path = os.path.join(opf_dir, cover_href).replace('\\', '/')

                        try:
                            cover_data = zip_ref.read(cover_path)
                            metadata['cover_data'] = cover_data
                        except:
                            pass
                        break

            return metadata
    except Exception as e:
        print(f"Errore nell'estrazione metadati EPUB: {e}")
        return None


def extract_pdf_metadata(pdf_path):
    """Estrae metadati da file PDF"""
    try:
        with open(pdf_path, 'rb') as f:
            pdf_reader = PyPDF2.PdfReader(f)
            info = pdf_reader.metadata

            metadata = {}
            metadata['title'] = info.get('/Title', os.path.basename(pdf_path).replace('.pdf', ''))
            metadata['author'] = info.get('/Author', 'Autore Sconosciuto')
            metadata['description'] = info.get('/Subject', '')
            metadata['pages'] = len(pdf_reader.pages)

            return metadata
    except Exception as e:
        print(f"Errore nell'estrazione metadati PDF: {e}")
        return None


def save_cover(book_id, cover_data):
    """Salva la copertina come immagine"""
    try:
        cover_path = os.path.join(COVERS_FOLDER, f"{book_id}.jpg")

        # Converti e salva l'immagine
        img = Image.open(io.BytesIO(cover_data))
        img = img.convert('RGB')
        img.thumbnail((400, 600), Image.Resampling.LANCZOS)
        img.save(cover_path, 'JPEG', quality=85)

        return f"/covers/{book_id}.jpg"
    except Exception as e:
        print(f"Errore nel salvataggio copertina: {e}")
        return None


def scan_books():
    """Scansiona la cartella dei libri e aggiorna i metadati"""
    metadata = load_metadata()
    updated = False

    # Scansiona tutti i file nella cartella books
    for filename in os.listdir(BOOKS_FOLDER):
        filepath = os.path.join(BOOKS_FOLDER, filename)

        if not os.path.isfile(filepath):
            continue

        # Supporta solo EPUB e PDF
        ext = os.path.splitext(filename)[1].lower()
        if ext not in ['.epub', '.pdf']:
            continue

        book_id = get_file_hash(filepath)

        # Se il libro è già nei metadati, salta
        if book_id in metadata:
            continue

        print(f"Nuovo libro trovato: {filename}")

        # Estrai metadati
        book_metadata = None
        if ext == '.epub':
            book_metadata = extract_epub_metadata(filepath)
        elif ext == '.pdf':
            book_metadata = extract_pdf_metadata(filepath)

        if book_metadata:
            # Salva la copertina se presente
            cover_url = None
            if 'cover_data' in book_metadata:
                cover_url = save_cover(book_id, book_metadata['cover_data'])
                del book_metadata['cover_data']

            metadata[book_id] = {
                'id': book_id,
                'filename': filename,
                'title': book_metadata.get('title', filename),
                'author': book_metadata.get('author', 'Autore Sconosciuto'),
                'description': book_metadata.get('description', ''),
                'cover': cover_url,
                'format': ext[1:].upper(),
                'added_date': datetime.now().isoformat(),
                'file_size': os.path.getsize(filepath),
                'pages': book_metadata.get('pages', 0)
            }
            updated = True

    if updated:
        save_metadata(metadata)

    return metadata


@app.route('/')
def index():
    """Pagina principale"""
    return render_template('index.html')


@app.route('/api/books')
def get_books():
    """Restituisce la lista di tutti i libri"""
    metadata = scan_books()
    reading_state = load_reading_state()

    # Aggiungi lo stato di lettura ai metadati
    books = []
    for book_id, book_data in metadata.items():
        book = book_data.copy()
        if book_id in reading_state:
            book['reading_progress'] = reading_state[book_id].get('progress', 0)
            book['last_read'] = reading_state[book_id].get('last_read', None)
            book['current_page'] = reading_state[book_id].get('current_page', 0)
        else:
            book['reading_progress'] = 0
            book['last_read'] = None
            book['current_page'] = 0
        books.append(book)

    # Ordina per data di aggiunta (più recenti prima)
    books.sort(key=lambda x: x.get('added_date', ''), reverse=True)

    return jsonify(books)


@app.route('/api/books/<book_id>')
def get_book(book_id):
    """Restituisce i dettagli di un libro specifico"""
    metadata = load_metadata()
    reading_state = load_reading_state()

    if book_id not in metadata:
        return jsonify({'error': 'Libro non trovato'}), 404

    book = metadata[book_id].copy()
    if book_id in reading_state:
        book['reading_progress'] = reading_state[book_id].get('progress', 0)
        book['last_read'] = reading_state[book_id].get('last_read', None)
        book['current_page'] = reading_state[book_id].get('current_page', 0)
    else:
        book['reading_progress'] = 0
        book['last_read'] = None
        book['current_page'] = 0

    return jsonify(book)


@app.route('/api/books/<book_id>/file')
def get_book_file(book_id):
    """Restituisce il file del libro"""
    metadata = load_metadata()

    if book_id not in metadata:
        return jsonify({'error': 'Libro non trovato'}), 404

    filename = metadata[book_id]['filename']
    filepath = os.path.join(BOOKS_FOLDER, filename)

    if not os.path.exists(filepath):
        return jsonify({'error': 'File non trovato'}), 404

    return send_file(filepath, as_attachment=False)

@app.route('/api/books/<book_id>/content')
def get_book_content(book_id):
    """Restituisce il contenuto del libro per la lettura inline"""
    metadata = load_metadata()

    if book_id not in metadata:
        return jsonify({'error': 'Libro non trovato'}), 404

    filename = metadata[book_id]['filename']
    filepath = os.path.join(BOOKS_FOLDER, filename)

    if not os.path.exists(filepath):
        return jsonify({'error': 'File non trovato'}), 404

    # Per EPUB, serve il file direttamente
    # Per PDF, usa il viewer integrato
    return send_file(filepath, mimetype='application/epub+zip' if filename.endswith('.epub') else 'application/pdf')

@app.route('/api/books/<book_id>/progress', methods=['POST'])
def update_progress(book_id):
    """Aggiorna lo stato di lettura di un libro"""
    data = request.json
    reading_state = load_reading_state()

    if book_id not in reading_state:
        reading_state[book_id] = {}

    reading_state[book_id]['progress'] = data.get('progress', 0)
    reading_state[book_id]['current_page'] = data.get('current_page', 0)
    reading_state[book_id]['last_read'] = datetime.now().isoformat()

    save_reading_state(reading_state)

    return jsonify({'success': True})


@app.route('/covers/<filename>')
def get_cover(filename):
    """Restituisce la copertina di un libro"""
    return send_from_directory(COVERS_FOLDER, filename)


@app.route('/api/search')
def search_books():
    """Cerca libri per titolo o autore"""
    query = request.args.get('q', '').lower()
    metadata = load_metadata()

    results = []
    for book_id, book_data in metadata.items():
        title = book_data.get('title', '').lower()
        author = book_data.get('author', '').lower()

        if query in title or query in author:
            results.append(book_data)

    return jsonify(results)


@app.route('/api/rescan', methods=['POST'])
def rescan_library():
    """Forza la scansione della libreria"""
    metadata = scan_books()
    return jsonify({'success': True, 'count': len(metadata)})


if __name__ == '__main__':
    print("=" * 60)
    print("📚 Book Reader - Stile Apple Books")
    print("=" * 60)
    print(f"📁 Cartella libri: {BOOKS_FOLDER}")
    print(f"🖼️  Cartella copertine: {COVERS_FOLDER}")
    print(f"💾 File metadati: {METADATA_FILE}")
    print(f"📖 File stato lettura: {READING_STATE_FILE}")
    print("=" * 60)
    print("🚀 Server in avvio su http://localhost:5010")
    print("=" * 60)

    # Scansiona i libri all'avvio
    scan_books()

    app.run(host='0.0.0.0', port=5010, debug=True)
