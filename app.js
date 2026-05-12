/**
 * Book Reader - Apple Books Style
 * JavaScript per gestione libreria, lettore e interazioni
 */

// ==================== State Management ====================
const AppState = {
    books: [],
    filteredBooks: [],
    currentFilter: 'all',
    currentSort: 'recent',
    currentBook: null,
    searchQuery: '',
    theme: localStorage.getItem('theme') || 'light',
    viewMode: localStorage.getItem('viewMode') || 'grid',
    epubReader: null
};

// ==================== DOM Elements ====================
const DOM = {
    // Header
    searchInput: document.getElementById('searchInput'),
    themeToggle: document.getElementById('themeToggle'),
    rescanBtn: document.getElementById('rescanBtn'),
    viewToggle: document.getElementById('viewToggle'),

    // Sidebar
    navItems: document.querySelectorAll('.nav-item'),
    allCount: document.getElementById('allCount'),
    readingCount: document.getElementById('readingCount'),
    epubCount: document.getElementById('epubCount'),
    pdfCount: document.getElementById('pdfCount'),
    storageValue: document.getElementById('storageValue'),

    // Library
    sectionTitle: document.getElementById('sectionTitle'),
    sortSelect: document.getElementById('sortSelect'),
    loadingState: document.getElementById('loadingState'),
    emptyState: document.getElementById('emptyState'),
    booksGrid: document.getElementById('booksGrid'),
    rescanEmptyBtn: document.getElementById('rescanEmptyBtn'),

    // Modal
    bookModal: document.getElementById('bookModal'),
    modalOverlay: document.getElementById('modalOverlay'),
    modalClose: document.getElementById('modalClose'),
    modalCover: document.getElementById('modalCover'),
    modalTitle: document.getElementById('modalTitle'),
    modalAuthor: document.getElementById('modalAuthor'),
    modalFormat: document.getElementById('modalFormat'),
    modalPages: document.getElementById('modalPages'),
    modalPagesContainer: document.getElementById('modalPagesContainer'),
    modalSize: document.getElementById('modalSize'),
    modalDescription: document.getElementById('modalDescription'),
    progressSection: document.getElementById('progressSection'),
    progressPercent: document.getElementById('progressPercent'),
    progressFill: document.getElementById('progressFill'),
    lastRead: document.getElementById('lastRead'),
    readBtn: document.getElementById('readBtn'),
    readBtnText: document.getElementById('readBtnText'),

    // Reader
    readerView: document.getElementById('readerView'),
    readerBack: document.getElementById('readerBack'),
    readerTitle: document.getElementById('readerTitle'),
    readerContent: document.getElementById('readerContent'),
    epubFrame: document.getElementById('epubFrame'),
    pdfEmbed: document.getElementById('pdfEmbed'),
    readerProgressSlider: document.getElementById('readerProgressSlider'),
    readerProgressText: document.getElementById('readerProgressText'),
    readerPageInfo: document.getElementById('readerPageInfo'),

    // Toast
    toastContainer: document.getElementById('toastContainer')
};

// ==================== Initialization ====================
document.addEventListener('DOMContentLoaded', () => {
    initializeApp();
    attachEventListeners();
    loadBooks();
});

function initializeApp() {
    // Applica tema salvato
    document.documentElement.setAttribute('data-theme', AppState.theme);

    // Applica modalità vista salvata
    if (AppState.viewMode === 'list') {
        DOM.viewToggle.classList.add('list-view');
        DOM.booksGrid.classList.add('list-view');
    }
}

// ==================== Event Listeners ====================
function attachEventListeners() {
    // Search
    DOM.searchInput.addEventListener('input', debounce(handleSearch, 300));

    // Theme Toggle
    DOM.themeToggle.addEventListener('click', toggleTheme);

    // Rescan
    DOM.rescanBtn.addEventListener('click', rescanLibrary);
    DOM.rescanEmptyBtn.addEventListener('click', rescanLibrary);

    // View Toggle
    DOM.viewToggle.addEventListener('click', toggleViewMode);

    // Sidebar Navigation
    DOM.navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const filter = item.dataset.filter;
            setFilter(filter);
        });
    });

    // Sort
    DOM.sortSelect.addEventListener('change', (e) => {
        AppState.currentSort = e.target.value;
        sortAndRenderBooks();
    });

    // Modal
    DOM.modalClose.addEventListener('click', closeModal);
    DOM.modalOverlay.addEventListener('click', closeModal);
    DOM.readBtn.addEventListener('click', openReader);

    // Reader
    DOM.readerBack.addEventListener('click', closeReader);
    DOM.readerProgressSlider.addEventListener('input', handleReaderProgress);

    // Keyboard shortcuts
    document.addEventListener('keydown', handleKeyboard);
}

// ==================== API Functions ====================
async function loadBooks() {
    try {
        showLoading();
        const response = await fetch('/api/books');

        if (!response.ok) {
            throw new Error('Errore nel caricamento dei libri');
        }

        AppState.books = await response.json();
        AppState.filteredBooks = [...AppState.books];

        updateCounts();
        sortAndRenderBooks();
        hideLoading();

        if (AppState.books.length === 0) {
            showEmptyState();
        }
    } catch (error) {
        console.error('Errore:', error);
        showToast('Errore nel caricamento della libreria', 'error');
        hideLoading();
        showEmptyState();
    }
}

async function rescanLibrary() {
    try {
        showToast('Scansione in corso...', 'info');

        const response = await fetch('/api/rescan', {
            method: 'POST'
        });

        if (!response.ok) {
            throw new Error('Errore nella scansione');
        }

        const result = await response.json();
        showToast(`Libreria aggiornata! ${result.count} libri trovati`, 'success');

        // Ricarica i libri
        await loadBooks();
    } catch (error) {
        console.error('Errore:', error);
        showToast('Errore nell\'aggiornamento della libreria', 'error');
    }
}

async function updateBookProgress(bookId, progress, currentPage) {
    try {
        const response = await fetch(`/api/books/${bookId}/progress`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                progress: progress,
                current_page: currentPage
            })
        });

        if (!response.ok) {
            throw new Error('Errore nel salvataggio del progresso');
        }

        // Aggiorna lo stato locale
        const book = AppState.books.find(b => b.id === bookId);
        if (book) {
            book.reading_progress = progress;
            book.current_page = currentPage;
            book.last_read = new Date().toISOString();
        }
    } catch (error) {
        console.error('Errore:', error);
    }
}

// ==================== Filter & Sort ====================
function setFilter(filter) {
    AppState.currentFilter = filter;

    // Aggiorna UI sidebar
    DOM.navItems.forEach(item => {
        if (item.dataset.filter === filter) {
            item.classList.add('active');
        } else {
            item.classList.remove('active');
        }
    });

    // Aggiorna titolo sezione
    const titles = {
        'all': 'Tutti i libri',
        'reading': 'In lettura',
        'epub': 'Libri EPUB',
        'pdf': 'Documenti PDF'
    };
    DOM.sectionTitle.textContent = titles[filter] || 'Tutti i libri';

    // Filtra e renderizza
    filterBooks();
    sortAndRenderBooks();
}

function filterBooks() {
    let filtered = [...AppState.books];

    // Applica filtro categoria
    switch (AppState.currentFilter) {
        case 'reading':
            filtered = filtered.filter(book => book.reading_progress > 0 && book.reading_progress < 100);
            break;
        case 'epub':
            filtered = filtered.filter(book => book.format === 'EPUB');
            break;
        case 'pdf':
            filtered = filtered.filter(book => book.format === 'PDF');
            break;
    }

    // Applica ricerca
    if (AppState.searchQuery) {
        const query = AppState.searchQuery.toLowerCase();
        filtered = filtered.filter(book => 
            book.title.toLowerCase().includes(query) ||
            book.author.toLowerCase().includes(query)
        );
    }

    AppState.filteredBooks = filtered;
}

function sortAndRenderBooks() {
    const sorted = [...AppState.filteredBooks];

    switch (AppState.currentSort) {
        case 'recent':
            sorted.sort((a, b) => new Date(b.added_date) - new Date(a.added_date));
            break;
        case 'title':
            sorted.sort((a, b) => a.title.localeCompare(b.title));
            break;
        case 'author':
            sorted.sort((a, b) => a.author.localeCompare(b.author));
            break;
        case 'progress':
            sorted.sort((a, b) => b.reading_progress - a.reading_progress);
            break;
    }

    renderBooks(sorted);
}

function handleSearch(e) {
    AppState.searchQuery = e.target.value;
    filterBooks();
    sortAndRenderBooks();
}

// ==================== Rendering ====================
function renderBooks(books) {
    DOM.booksGrid.innerHTML = '';

    if (books.length === 0) {
        showEmptyState();
        return;
    }

    hideEmptyState();

    books.forEach((book, index) => {
        const bookCard = createBookCard(book, index);
        DOM.booksGrid.appendChild(bookCard);
    });
}

function createBookCard(book, index) {
    const card = document.createElement('div');
    card.className = 'book-card';
    card.style.animationDelay = `${index * 0.05}s`;

    const coverUrl = book.cover || generatePlaceholderCover(book.title);
    const progress = book.reading_progress || 0;

    card.innerHTML = `
        <div class="book-cover-container">
            ${book.cover ? 
                `<img src="${coverUrl}" alt="${book.title}" class="book-cover">` :
                `<div class="book-cover-placeholder">📖</div>`
            }
            <span class="book-format-badge">${book.format}</span>
            ${progress > 0 ? `
                <div class="book-progress-overlay">
                    <div class="book-progress-bar" style="width: ${progress}%"></div>
                </div>
            ` : ''}
        </div>
        <div class="book-info">
            <h3 class="book-title">${escapeHtml(book.title)}</h3>
            <p class="book-author">${escapeHtml(book.author)}</p>
        </div>
    `;

    card.addEventListener('click', () => openBookModal(book));

    return card;
}

function openBookModal(book) {
    AppState.currentBook = book;

    // Popola modal
    DOM.modalCover.src = book.cover || '';
    DOM.modalCover.alt = book.title;
    DOM.modalTitle.textContent = book.title;
    DOM.modalAuthor.textContent = book.author;
    DOM.modalFormat.textContent = book.format;
    DOM.modalSize.textContent = formatFileSize(book.file_size);
    DOM.modalDescription.textContent = book.description || 'Nessuna descrizione disponibile.';

    // Pagine (solo per PDF)
    if (book.pages && book.pages > 0) {
        DOM.modalPages.textContent = `${book.pages} pagine`;
        DOM.modalPagesContainer.style.display = 'flex';
    } else {
        DOM.modalPagesContainer.style.display = 'none';
    }

    // Progresso
    const progress = book.reading_progress || 0;
    if (progress > 0) {
        DOM.progressSection.style.display = 'block';
        DOM.progressPercent.textContent = `${Math.round(progress)}%`;
        DOM.progressFill.style.width = `${progress}%`;

        if (book.last_read) {
            const lastReadDate = new Date(book.last_read);
            DOM.lastRead.textContent = `Ultima lettura: ${formatDate(lastReadDate)}`;
        }

        DOM.readBtnText.textContent = progress >= 100 ? 'Rileggi' : 'Continua a leggere';
    } else {
        DOM.progressSection.style.display = 'none';
        DOM.readBtnText.textContent = 'Inizia a leggere';
    }

    // Mostra modal
    DOM.bookModal.classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closeModal() {
    DOM.bookModal.classList.remove('active');
    document.body.style.overflow = '';
    AppState.currentBook = null;
}

// ==================== Reader ====================
function openReader() {
    if (!AppState.currentBook) return;

    const book = AppState.currentBook;

    // Chiudi modal
    closeModal();

    // Configura reader
    DOM.readerTitle.textContent = book.title;
    DOM.readerView.classList.add('active');
    document.body.style.overflow = 'hidden';

    // Carica il libro
    const fileUrl = `/api/books/${book.id}/content`;

    if (book.format === 'EPUB') {
        loadEpub(fileUrl, book);
    } else if (book.format === 'PDF') {
        loadPdf(fileUrl, book);
    }

    // Imposta progresso iniziale
    const progress = book.reading_progress || 0;
    DOM.readerProgressSlider.value = progress;
    DOM.readerProgressText.textContent = `${Math.round(progress)}%`;
}

function loadEpub(url, book) {
    DOM.epubFrame.style.display = 'none';
    DOM.pdfEmbed.style.display = 'none';

    // Pulisci il contenuto precedente
    DOM.readerContent.innerHTML = '<div id="epub-viewer" style="width: 100%; height: 100%;"></div>';

    showToast('Caricamento EPUB...', 'info');

    // Carica epub.js dalla CDN
    if (!window.ePub) {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/epubjs@0.3.93/dist/epub.min.js';
        script.onload = () => initEpubReader(url, book);
        script.onerror = () => {
            showToast('Errore nel caricamento del lettore EPUB', 'error');
            // Fallback: apri in una nuova finestra
            window.open(url, '_blank');
        };
        document.head.appendChild(script);
    } else {
        initEpubReader(url, book);
    }
}

function initEpubReader(url, book) {
    try {
        // Crea il lettore EPUB
        const epubBook = ePub(url);
        const rendition = epubBook.renderTo('epub-viewer', {
            width: '100%',
            height: '100%',
            spread: 'none'
        });

        // Carica la posizione salvata o inizia dall'inizio
        const savedProgress = book.reading_progress || 0;
        const savedLocation = localStorage.getItem(`epub-location-${book.id}`);

        if (savedLocation) {
            rendition.display(savedLocation);
        } else {
            rendition.display();
        }

        // Salva il reader nello stato
        AppState.epubReader = {
            book: epubBook,
            rendition: rendition
        };

        // Gestisci la navigazione con le frecce
        document.addEventListener('keydown', handleEpubNavigation);

        // Aggiungi controlli di navigazione
        rendition.on('relocated', (location) => {
            // Salva la posizione
            localStorage.setItem(`epub-location-${book.id}`, location.start.cfi);

            // Calcola e aggiorna il progresso
            epubBook.locations.generate(1024).then(() => {
                const progress = epubBook.locations.percentageFromCfi(location.start.cfi) * 100;
                DOM.readerProgressSlider.value = progress;
                DOM.readerProgressText.textContent = `${Math.round(progress)}%`;

                // Salva il progresso (debounced)
                debouncedSaveProgress(book.id, progress, 0);
            });
        });

        // Click per navigare
        rendition.on('click', (event) => {
            const x = event.clientX;
            const width = window.innerWidth;

            if (x < width / 3) {
                rendition.prev();
            } else if (x > (width * 2) / 3) {
                rendition.next();
            }
        });

        showToast('Libro caricato! Usa le frecce o clicca ai lati per navigare', 'success');

    } catch (error) {
        console.error('Errore nel caricamento EPUB:', error);
        showToast('Errore nel caricamento del libro', 'error');
    }
}

function handleEpubNavigation(e) {
    if (!AppState.epubReader || !DOM.readerView.classList.contains('active')) return;

    if (e.key === 'ArrowLeft') {
        e.preventDefault();
        AppState.epubReader.rendition.prev();
    } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        AppState.epubReader.rendition.next();
    }
}

function loadPdf(url, book) {
    DOM.epubFrame.style.display = 'none';
    DOM.pdfEmbed.style.display = 'block';
    DOM.readerContent.innerHTML = '';
    DOM.readerContent.appendChild(DOM.pdfEmbed);

    DOM.pdfEmbed.src = url;

    if (book.pages) {
        DOM.readerPageInfo.textContent = `${book.pages} pagine`;
    }

    showToast('Caricamento PDF...', 'info');
}

function closeReader() {
    DOM.readerView.classList.remove('active');
    document.body.style.overflow = '';

    // Salva progresso finale
    if (AppState.currentBook) {
        const progress = parseFloat(DOM.readerProgressSlider.value);
        updateBookProgress(AppState.currentBook.id, progress, 0);
    }

    // Pulisci reader
    if (AppState.epubReader) {
        AppState.epubReader.rendition.destroy();
        AppState.epubReader = null;
    }
    DOM.epubFrame.src = '';
    DOM.pdfEmbed.src = '';
    DOM.readerContent.innerHTML = `
        <iframe id="epubFrame" style="display: none;"></iframe>
        <embed id="pdfEmbed" type="application/pdf" style="display: none;">
    `;
    DOM.epubFrame = document.getElementById('epubFrame');
    DOM.pdfEmbed = document.getElementById('pdfEmbed');

    // Rimuovi event listener
    document.removeEventListener('keydown', handleEpubNavigation);

    // Ricarica libri per aggiornare i progressi
    loadBooks();
}

function handleReaderProgress(e) {
    const progress = parseFloat(e.target.value);
    DOM.readerProgressText.textContent = `${Math.round(progress)}%`;

    // Per EPUB, naviga alla posizione
    if (AppState.epubReader && AppState.currentBook.format === 'EPUB') {
        const percentage = progress / 100;
        AppState.epubReader.book.locations.generate(1024).then(() => {
            const cfi = AppState.epubReader.book.locations.cfiFromPercentage(percentage);
            AppState.epubReader.rendition.display(cfi);
        });
    }

    // Salva progresso (debounced)
    if (AppState.currentBook) {
        debouncedSaveProgress(AppState.currentBook.id, progress, 0);
    }
}

const debouncedSaveProgress = debounce((bookId, progress, page) => {
    updateBookProgress(bookId, progress, page);
}, 1000);

// ==================== UI Functions ====================
function updateCounts() {
    const total = AppState.books.length;
    const reading = AppState.books.filter(b => b.reading_progress > 0 && b.reading_progress < 100).length;
    const epub = AppState.books.filter(b => b.format === 'EPUB').length;
    const pdf = AppState.books.filter(b => b.format === 'PDF').length;

    DOM.allCount.textContent = total;
    DOM.readingCount.textContent = reading;
    DOM.epubCount.textContent = epub;
    DOM.pdfCount.textContent = pdf;

    // Calcola spazio utilizzato
    const totalSize = AppState.books.reduce((sum, book) => sum + (book.file_size || 0), 0);
    DOM.storageValue.textContent = formatFileSize(totalSize);
}

function toggleTheme() {
    AppState.theme = AppState.theme === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', AppState.theme);
    localStorage.setItem('theme', AppState.theme);

    showToast(`Tema ${AppState.theme === 'light' ? 'chiaro' : 'scuro'} attivato`, 'success');
}

function toggleViewMode() {
    AppState.viewMode = AppState.viewMode === 'grid' ? 'list' : 'grid';

    if (AppState.viewMode === 'list') {
        DOM.viewToggle.classList.add('list-view');
        DOM.booksGrid.classList.add('list-view');
    } else {
        DOM.viewToggle.classList.remove('list-view');
        DOM.booksGrid.classList.remove('list-view');
    }

    localStorage.setItem('viewMode', AppState.viewMode);
}

function showLoading() {
    DOM.loadingState.style.display = 'flex';
    DOM.booksGrid.style.display = 'none';
    DOM.emptyState.style.display = 'none';
}

function hideLoading() {
    DOM.loadingState.style.display = 'none';
    DOM.booksGrid.style.display = 'grid';
}

function showEmptyState() {
    DOM.emptyState.style.display = 'flex';
    DOM.booksGrid.style.display = 'none';
}

function hideEmptyState() {
    DOM.emptyState.style.display = 'none';
    DOM.booksGrid.style.display = 'grid';
}

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;

    DOM.toastContainer.appendChild(toast);

    setTimeout(() => {
        toast.style.animation = 'slideOutRight 0.3s ease forwards';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// ==================== Keyboard Shortcuts ====================
function handleKeyboard(e) {
    // ESC per chiudere modal/reader
    if (e.key === 'Escape') {
        if (DOM.readerView.classList.contains('active')) {
            closeReader();
        } else if (DOM.bookModal.classList.contains('active')) {
            closeModal();
        }
    }

    // Ctrl/Cmd + K per focus su ricerca
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        DOM.searchInput.focus();
    }

    // Ctrl/Cmd + R per rescan
    if ((e.ctrlKey || e.metaKey) && e.key === 'r') {
        e.preventDefault();
        rescanLibrary();
    }
}

// ==================== Utility Functions ====================
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}

function formatDate(date) {
    const now = new Date();
    const diff = now - date;
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));

    if (days === 0) return 'Oggi';
    if (days === 1) return 'Ieri';
    if (days < 7) return `${days} giorni fa`;
    if (days < 30) return `${Math.floor(days / 7)} settimane fa`;
    if (days < 365) return `${Math.floor(days / 30)} mesi fa`;
    return date.toLocaleDateString('it-IT');
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function generatePlaceholderCover(title) {
    // Genera un colore basato sul titolo
    let hash = 0;
    for (let i = 0; i < title.length; i++) {
        hash = title.charCodeAt(i) + ((hash << 5) - hash);
    }
    const color = `hsl(${hash % 360}, 60%, 50%)`;

    return `data:image/svg+xml,${encodeURIComponent(`
        <svg width="200" height="300" xmlns="http://www.w3.org/2000/svg">
            <rect width="200" height="300" fill="${color}"/>
            <text x="50%" y="50%" text-anchor="middle" fill="white" font-size="60" font-family="Arial">📖</text>
        </svg>
    `)}`;
}

console.log('📚 Book Reader initialized');
