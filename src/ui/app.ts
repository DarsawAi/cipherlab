import {
  PALETTE,
  buildConfig,
  canSubmitGuess,
  clearPeg,
  createSession,
  setPeg,
  submitGuess,
  wipeSession,
  type GameSession,
  type ModeId,
} from '../game/engine.ts';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function mountApp(root: HTMLElement): void {
  let currentMode: ModeId = 'classic';
  let allowDuplicates = true;
  let showLabels = false;
  let showRules = false;
  let session: GameSession = createSession(buildConfig(currentMode, allowDuplicates));

  const shell = el('div', 'app-shell');

  // Header
  const header = el('header', 'top-bar');
  const brandGroup = el('div', 'brand-group');
  const brandMark = el('div', 'brand-mark');
  for (let i = 0; i < 4; i++) {
    brandMark.appendChild(el('span', `brand-dot peg-color-${i}`));
  }
  const titleWrap = el('div', 'brand-text');
  titleWrap.appendChild(el('h1', 'brand-title', 'CipherLab'));
  titleWrap.appendChild(el('span', 'brand-sub', 'Ephemeral Code Breaker'));
  brandGroup.append(brandMark, titleWrap);

  const headerActions = el('div', 'header-actions');
  const labelsBtn = el('button', 'btn btn-ghost', 'Labels: Off');
  labelsBtn.type = 'button';
  labelsBtn.setAttribute('aria-pressed', 'false');

  const rulesBtn = el('button', 'btn btn-ghost', 'Rules');
  rulesBtn.type = 'button';

  const newGameBtn = el('button', 'btn btn-primary', 'New Cipher');
  newGameBtn.type = 'button';

  headerActions.append(labelsBtn, rulesBtn, newGameBtn);
  header.append(brandGroup, headerActions);

  // Controls bar (mode + duplicates)
  const controlsBar = el('section', 'controls-bar');
  controlsBar.setAttribute('aria-label', 'Game settings');

  const modeGroup = el('div', 'mode-group');
  const modeButtons = new Map<ModeId, HTMLButtonElement>();
  const modes: { id: ModeId; label: string }[] = [
    { id: 'classic', label: 'Classic (4×6)' },
    { id: 'blitz', label: 'Blitz (7 tries)' },
    { id: 'master', label: 'Master (5×8)' },
  ];

  for (const m of modes) {
    const btn = el('button', 'seg-btn', m.label);
    btn.type = 'button';
    btn.dataset['mode'] = m.id;
    btn.addEventListener('click', () => {
      if (currentMode === m.id) return;
      currentMode = m.id;
      resetGame();
    });
    modeButtons.set(m.id, btn);
    modeGroup.appendChild(btn);
  }

  const dupBtn = el('button', 'seg-btn', 'Duplicates: On');
  dupBtn.type = 'button';
  dupBtn.addEventListener('click', () => {
    allowDuplicates = !allowDuplicates;
    resetGame();
  });

  controlsBar.append(modeGroup, dupBtn);

  // Main game card
  const main = el('main', 'game-card');

  // Secret Shield
  const secretBar = el('div', 'secret-bar');
  const secretLabel = el('span', 'secret-label', 'SECRET CIPHER');
  const secretSlots = el('div', 'secret-slots');
  secretBar.append(secretLabel, secretSlots);

  // Status banner (hidden while playing)
  const statusBanner = el('div', 'status-banner');
  statusBanner.setAttribute('role', 'status');
  statusBanner.setAttribute('aria-live', 'polite');

  // Board
  const board = el('div', 'board');
  board.setAttribute('aria-label', 'Guess history and active row');

  // Dock (Palette + Submit/Clear)
  const dock = el('section', 'dock');
  dock.setAttribute('aria-label', 'Color palette and controls');

  const paletteRow = el('div', 'palette-row');
  const dockActions = el('div', 'dock-actions');
  const clearSlotBtn = el('button', 'btn btn-ghost', 'Clear Peg');
  clearSlotBtn.type = 'button';
  const submitBtn = el('button', 'btn btn-submit', 'Submit Guess');
  submitBtn.type = 'button';
  dockActions.append(clearSlotBtn, submitBtn);
  dock.append(paletteRow, dockActions);

  main.append(secretBar, statusBanner, board, dock);

  // Footer
  const footer = el('footer', 'app-footer');
  footer.appendChild(
    el(
      'p',
      'privacy-note',
      'Zero storage • Zero tracking • Everything wiped from memory when you leave.',
    ),
  );
  footer.appendChild(
    el('p', 'shortcut-note', 'Keys: 1–8 pick color • ←/→ select slot • Backspace clear • Enter submit'),
  );

  // Rules Modal
  const modalBackdrop = el('div', 'modal-backdrop hidden');
  modalBackdrop.setAttribute('role', 'dialog');
  modalBackdrop.setAttribute('aria-modal', 'true');
  modalBackdrop.setAttribute('aria-labelledby', 'rules-title');

  const modalCard = el('div', 'modal-card');
  const modalHeader = el('div', 'modal-header');
  const modalTitle = el('h2', 'modal-title', 'How to Play CipherLab');
  modalTitle.id = 'rules-title';
  const closeModalBtn = el('button', 'btn btn-ghost', 'Close');
  closeModalBtn.type = 'button';
  modalHeader.append(modalTitle, closeModalBtn);

  const modalBody = el('div', 'modal-body');
  const p1 = el(
    'p',
    undefined,
    'Break the hidden color cipher before you run out of attempts. Each guess returns two types of feedback pegs:',
  );
  const legendList = el('ul', 'rules-list');

  const liExact = el('li');
  const exactDot = el('span', 'fb-peg fb-exact inline-peg');
  liExact.append(exactDot, document.createTextNode(' Emerald peg: Right color in the exact position.'));

  const liMisplaced = el('li');
  const misplacedDot = el('span', 'fb-peg fb-misplaced inline-peg');
  liMisplaced.append(
    misplacedDot,
    document.createTextNode(' Amber peg: Right color, but in the wrong position.'),
  );

  const liEmpty = el('li');
  const emptyDot = el('span', 'fb-peg fb-empty inline-peg');
  liEmpty.append(emptyDot, document.createTextNode(' Empty slot: Color is not in the remaining cipher.'));

  legendList.append(liExact, liMisplaced, liEmpty);

  const p2 = el(
    'p',
    'rules-privacy',
    'Privacy guarantee: Your secret code is generated locally using your browser’s cryptographically secure random generator (Web Crypto). Nothing is saved to disk, cookies, or any server.',
  );
  modalBody.append(p1, legendList, p2);
  modalCard.append(modalHeader, modalBody);
  modalBackdrop.appendChild(modalCard);

  shell.append(header, controlsBar, main, footer, modalBackdrop);
  root.replaceChildren(shell);

  function resetGame(): void {
    wipeSession(session);
    session = createSession(buildConfig(currentMode, allowDuplicates));
    render();
  }

  function renderSecret(): void {
    const revealed = session.status !== 'playing';
    secretBar.classList.toggle('revealed', revealed);
    secretLabel.textContent = revealed ? 'CIPHER REVEALED' : 'SECRET CIPHER';

    const nodes: HTMLElement[] = [];
    for (let i = 0; i < session.config.codeLength; i++) {
      if (revealed) {
        const colorId = session.secret[i] ?? 0;
        const spec = PALETTE[colorId];
        const peg = el('div', `peg peg-lg peg-color-${colorId}`);
        peg.setAttribute('aria-label', spec ? spec.name : 'Unknown');
        if (showLabels && spec) {
          peg.textContent = spec.code;
        }
        nodes.push(peg);
      } else {
        nodes.push(el('div', 'peg peg-lg peg-hidden', '?'));
      }
    }
    secretSlots.replaceChildren(...nodes);
  }

  function renderStatusBanner(): void {
    if (session.status === 'playing') {
      statusBanner.className = 'status-banner hidden';
      statusBanner.replaceChildren();
      return;
    }

    const won = session.status === 'won';
    statusBanner.className = won ? 'status-banner status-won' : 'status-banner status-lost';
    const msg = won
      ? `Decrypted in ${session.rows.length} ${session.rows.length === 1 ? 'attempt' : 'attempts'}!`
      : `Signal lost — out of attempts (${session.config.maxAttempts}/${session.config.maxAttempts}).`;

    const textNode = el('span', 'status-text', msg);
    const playAgainBtn = el('button', 'btn btn-primary btn-sm', 'Play Again');
    playAgainBtn.type = 'button';
    playAgainBtn.addEventListener('click', resetGame);

    statusBanner.replaceChildren(textNode, playAgainBtn);
  }

  function renderBoard(): void {
    const rowNodes: HTMLElement[] = [];
    const activeRowIndex = session.rows.length;

    for (let r = 0; r < session.config.maxAttempts; r++) {
      const submitted = session.rows[r];
      const isActive = session.status === 'playing' && r === activeRowIndex;
      const rowEl = el('div', `board-row${isActive ? ' active' : ''}${submitted ? ' submitted' : ''}`);

      const numEl = el('span', 'row-num', String(r + 1).padStart(2, '0'));
      const pegsWrap = el('div', 'row-pegs');

      for (let c = 0; c < session.config.codeLength; c++) {
        if (submitted) {
          const colorId = submitted.pegs[c] ?? 0;
          const spec = PALETTE[colorId];
          const peg = el('div', `peg peg-color-${colorId}`);
          if (spec) {
            peg.setAttribute('aria-label', spec.name);
            if (showLabels) peg.textContent = spec.code;
          }
          pegsWrap.appendChild(peg);
        } else if (isActive) {
          const colorId = session.currentGuess[c] ?? null;
          const isSelected = session.selectedSlot === c;
          const slotBtn = el(
            'button',
            `peg peg-slot${colorId !== null ? ` peg-color-${colorId}` : ' peg-empty'}${isSelected ? ' selected' : ''}`,
          );
          slotBtn.type = 'button';
          if (colorId !== null) {
            const spec = PALETTE[colorId];
            slotBtn.setAttribute('aria-label', `Slot ${c + 1}: ${spec?.name ?? 'Color'}. Click to select or clear.`);
            if (showLabels && spec) slotBtn.textContent = spec.code;
          } else {
            slotBtn.setAttribute('aria-label', `Empty slot ${c + 1}`);
          }

          slotBtn.addEventListener('click', () => {
            if (session.selectedSlot === c && session.currentGuess[c] !== null) {
              clearPeg(session, c);
            } else {
              session.selectedSlot = c;
            }
            renderBoard();
            renderDockState();
          });
          pegsWrap.appendChild(slotBtn);
        } else {
          pegsWrap.appendChild(el('div', 'peg peg-future'));
        }
      }

      // Feedback cluster
      const fbWrap = el('div', `feedback-grid cols-${session.config.codeLength === 5 ? '3' : '2'}`);
      if (submitted) {
        const { exact, misplaced } = submitted.feedback;
        const empty = session.config.codeLength - exact - misplaced;
        for (let i = 0; i < exact; i++) {
          fbWrap.appendChild(el('span', 'fb-peg fb-exact'));
        }
        for (let i = 0; i < misplaced; i++) {
          fbWrap.appendChild(el('span', 'fb-peg fb-misplaced'));
        }
        for (let i = 0; i < empty; i++) {
          fbWrap.appendChild(el('span', 'fb-peg fb-empty'));
        }
      } else {
        for (let i = 0; i < session.config.codeLength; i++) {
          fbWrap.appendChild(el('span', 'fb-peg fb-empty'));
        }
      }

      rowEl.append(numEl, pegsWrap, fbWrap);
      rowNodes.push(rowEl);
    }

    board.replaceChildren(...rowNodes);
  }

  function renderPalette(): void {
    const buttons: HTMLElement[] = [];
    const disabled = session.status !== 'playing';

    for (let i = 0; i < session.config.paletteSize; i++) {
      const spec = PALETTE[i];
      if (!spec) continue;
      const btn = el('button', `palette-btn peg-color-${spec.id}`);
      btn.type = 'button';
      btn.disabled = disabled;
      btn.setAttribute('aria-label', `${spec.name} (${spec.code})`);
      btn.title = `${spec.name} (Key ${spec.code})`;
      if (showLabels) {
        btn.textContent = spec.code;
      }
      btn.addEventListener('click', () => {
        setPeg(session, session.selectedSlot, spec.id);
        renderBoard();
        renderDockState();
      });
      buttons.push(btn);
    }

    paletteRow.replaceChildren(...buttons);
  }

  function renderDockState(): void {
    const playing = session.status === 'playing';
    submitBtn.disabled = !canSubmitGuess(session);
    clearSlotBtn.disabled = !playing || session.currentGuess[session.selectedSlot] === null;
  }

  function renderControls(): void {
    for (const [modeId, btn] of modeButtons.entries()) {
      const active = modeId === currentMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    dupBtn.textContent = allowDuplicates ? 'Duplicates: On' : 'Duplicates: Off';
    dupBtn.classList.toggle('active', allowDuplicates);
    dupBtn.setAttribute('aria-pressed', String(allowDuplicates));

    labelsBtn.textContent = showLabels ? 'Labels: On' : 'Labels: Off';
    labelsBtn.setAttribute('aria-pressed', String(showLabels));
  }

  function renderModal(): void {
    modalBackdrop.classList.toggle('hidden', !showRules);
  }

  function render(): void {
    renderControls();
    renderSecret();
    renderStatusBanner();
    renderBoard();
    renderPalette();
    renderDockState();
    renderModal();
  }

  // Event listeners
  labelsBtn.addEventListener('click', () => {
    showLabels = !showLabels;
    render();
  });

  rulesBtn.addEventListener('click', () => {
    showRules = true;
    renderModal();
    closeModalBtn.focus();
  });

  closeModalBtn.addEventListener('click', () => {
    showRules = false;
    renderModal();
  });

  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) {
      showRules = false;
      renderModal();
    }
  });

  newGameBtn.addEventListener('click', resetGame);

  clearSlotBtn.addEventListener('click', () => {
    clearPeg(session, session.selectedSlot);
    renderBoard();
    renderDockState();
  });

  const handleSubmit = (): void => {
    if (submitGuess(session)) {
      render();
    }
  };

  submitBtn.addEventListener('click', handleSubmit);

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (showRules) {
      if (e.key === 'Escape') {
        showRules = false;
        renderModal();
      }
      return;
    }

    if (session.status !== 'playing') {
      if (e.key.toLowerCase() === 'r') {
        resetGame();
      }
      return;
    }

    if (e.key >= '1' && e.key <= '8') {
      const colorId = Number(e.key) - 1;
      if (colorId < session.config.paletteSize) {
        e.preventDefault();
        setPeg(session, session.selectedSlot, colorId);
        renderBoard();
        renderDockState();
      }
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      session.selectedSlot =
        (session.selectedSlot - 1 + session.config.codeLength) % session.config.codeLength;
      renderBoard();
      renderDockState();
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      session.selectedSlot = (session.selectedSlot + 1) % session.config.codeLength;
      renderBoard();
      renderDockState();
      return;
    }

    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      if (session.currentGuess[session.selectedSlot] !== null) {
        clearPeg(session, session.selectedSlot);
      } else {
        const prev =
          (session.selectedSlot - 1 + session.config.codeLength) % session.config.codeLength;
        clearPeg(session, prev);
      }
      renderBoard();
      renderDockState();
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  });

  // Wipe ephemeral memory on page exit
  const handleExitWipe = (): void => {
    wipeSession(session);
  };
  window.addEventListener('pagehide', handleExitWipe);
  window.addEventListener('beforeunload', handleExitWipe);

  render();
}
