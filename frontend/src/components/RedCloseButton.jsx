import React, { useEffect, useState, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * Standard Universal Red Close (✕) Button
 * Matches the reference Monthly Diet Sheet top-right close button across the entire application.
 */
export const RED_CLOSE_BUTTON_STYLE = {
  width: '38px',
  height: '38px',
  minWidth: '38px',
  minHeight: '38px',
  borderRadius: '6px',
  border: '2px solid #ffffff',
  backgroundColor: '#9f1239',
  backgroundImage: 'linear-gradient(180deg, #dc2626 0%, #9f1239 100%)',
  color: '#ffffff',
  fontWeight: 900,
  fontSize: '1.15rem',
  lineHeight: 1,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  boxShadow: '0 2px 8px rgba(159, 18, 57, 0.45)',
  padding: 0,
  flexShrink: 0,
  zIndex: 20,
  transition: 'transform 0.12s ease, box-shadow 0.12s ease, background-color 0.12s ease'
};

export function RedCloseButton({
  onClick,
  title = 'Close (மூடு)',
  style = {},
  className = '',
  ariaLabel = 'Close'
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
      data-gh-red-close="true"
      className={`gh-red-close-btn no-print ${className}`.trim()}
      style={{
        ...RED_CLOSE_BUTTON_STYLE,
        ...style
      }}
    >
      ✕
    </button>
  );
}

/**
 * GlobalRedCloseManager
 * Ensures EVERY window, slide, modal, pop-up, dashboard, and page in Desktop Mode
 * and Android Mobile Mode has the uniform Red Close (✕) Button at the EXTREME TOP-RIGHT CORNER.
 */
export function GlobalRedCloseManager() {
  const location = useLocation();
  const navigate = useNavigate();
  const [hasTopRightHeaderBtn, setHasTopRightHeaderBtn] = useState(false);

  // Determine fallback navigation target when closing a top-level page/dashboard
  const handleGlobalPageClose = useCallback(() => {
    // 1. First check if there is an open modal/popup/overlay in the DOM (excluding the global button itself)
    const allCloseBtns = Array.from(
      document.querySelectorAll('button[data-gh-red-close="true"]:not([data-gh-global-fallback="true"])')
    ).filter((btn) => {
      const rect = btn.getBoundingClientRect();
      const style = window.getComputedStyle(btn);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        style.opacity !== '0'
      );
    });

    // Check if any visible close button belongs to an open fixed modal/overlay
    for (let i = allCloseBtns.length - 1; i >= 0; i--) {
      const btn = allCloseBtns[i];
      const modalAncestor = btn.closest('.modal-overlay, .dialog-overlay, [role="dialog"], [data-gh-modal="true"]');
      if (modalAncestor) {
        btn.click();
        return;
      }
      // Also check if an ancestor has position: fixed and covers the screen (modal backdrop)
      let el = btn.parentElement;
      while (el && el !== document.body) {
        const st = window.getComputedStyle(el);
        if (st.position === 'fixed' && parseInt(st.zIndex || '0', 10) >= 900) {
          btn.click();
          return;
        }
        el = el.parentElement;
      }
    }

    // 2. Otherwise navigate back to previous screen or dashboard without closing the application
    const path = location.pathname.toLowerCase();
    if (path === '/' || path === '/home') {
      // On root landing page: close any custom open hash/query or go to departments if needed
      if (window.location.search || window.location.hash) {
        navigate('/', { replace: true });
      }
      return;
    }

    if (path === '/departments') {
      navigate('/');
      return;
    }

    if (window.history.length > 2) {
      navigate(-1);
    } else {
      navigate('/departments');
    }
  }, [location.pathname, navigate]);

  useEffect(() => {
    const upgradeExistingCloseButtonsAndModals = () => {
      try {
        // 1. Find all buttons that act as Close (✕ / × / Close) inside headers or modals
        const buttons = document.querySelectorAll('button:not([data-gh-global-fallback="true"])');
        buttons.forEach((btn) => {
          if (btn.dataset.ghRedCloseProcessed === 'true') return;
          const rawText = (btn.textContent || '').trim();
          const titleAttr = (btn.getAttribute('title') || '').toLowerCase();
          const ariaAttr = (btn.getAttribute('aria-label') || '').toLowerCase();

          const isSymbolClose =
            rawText === '✕' ||
            rawText === '×' ||
            rawText === '✖' ||
            rawText === '⨯' ||
            rawText === 'X';

          const hasLucideXIcon =
            rawText === '' &&
            Boolean(btn.querySelector('svg.lucide-x')) &&
            Boolean(
              btn.classList.contains('close-btn') ||
              btn.classList.contains('modal-close') ||
              btn.closest('.modal-header, .modal-overlay, .dialog-overlay, header, [role="dialog"]')
            );

          const isCloseClass =
            btn.classList.contains('close-btn') ||
            btn.classList.contains('modal-close') ||
            btn.classList.contains('modal-close-btn');

          const isCloseLabeled =
            rawText === '✕ Close' ||
            rawText === '× Close' ||
            isCloseClass ||
            hasLucideXIcon ||
            (isSymbolClose && (titleAttr.includes('close') || ariaAttr.includes('close')));

          if (isSymbolClose || isCloseLabeled) {
            // Skip tiny inline tag/chip clear buttons inside inputs (e.g. width < 26px or inside search input box)
            const rect = btn.getBoundingClientRect();
            const parentTag = btn.parentElement;
            const hasInputSibling =
              parentTag && parentTag.querySelector('input, textarea');
            if (hasInputSibling && !isCloseClass) {
              return;
            }

            btn.classList.add('gh-red-close-btn', 'no-print');
            btn.setAttribute('data-gh-red-close', 'true');
            btn.dataset.ghRedCloseProcessed = 'true';
            if (
              rawText === '✕ Close' ||
              rawText === '× Close' ||
              rawText === '×' ||
              rawText === 'X' ||
              hasLucideXIcon ||
              isCloseClass
            ) {
              btn.textContent = '✕';
            }
            if (!btn.getAttribute('title')) {
              btn.setAttribute('title', 'Close (மூடு)');
            }
          }
        });

        // 2. Check if there is already a visible Red Close button at the extreme top-right of the viewport
        const redBtns = Array.from(
          document.querySelectorAll('button[data-gh-red-close="true"]:not([data-gh-global-fallback="true"])')
        );
        const vw = window.innerWidth || document.documentElement.clientWidth;
        let foundTopRight = false;

        for (const b of redBtns) {
          const r = b.getBoundingClientRect();
          const st = window.getComputedStyle(b);
          if (
            r.width > 0 &&
            r.height > 0 &&
            st.display !== 'none' &&
            st.visibility !== 'hidden' &&
            r.top >= -4 &&
            r.top <= 95 &&
            vw - r.right <= 95
          ) {
            foundTopRight = true;
            break;
          }
        }
        setHasTopRightHeaderBtn(foundTopRight);

        // 3. Ensure top headers / admin-logout bars leave at least 64px on the right
        // whenever the global fixed Close (✕) button is shown at top:10px, right:12px
        const isRoot = location.pathname === '/' || location.pathname === '/home';
        const headerCandidates = document.querySelectorAll(
          'header, .app-header, .dept-header, [class*="header"], [class*="topbar"], [class*="top-bar"]'
        );
        headerCandidates.forEach((el) => {
          if (el.closest('.ghvdm-ticket-modal-overlay')) return;
          if (!foundTopRight && !isRoot) {
            const r = el.getBoundingClientRect();
            const st = window.getComputedStyle(el);
            if (
              r.width >= vw * 0.45 &&
              r.height >= 36 &&
              r.height <= 145 &&
              r.top >= -4 &&
              r.top <= 24 &&
              vw - r.right <= 56 &&
              st.display !== 'none' &&
              st.visibility !== 'hidden'
            ) {
              const curPadRight = parseFloat(st.paddingRight || '0') || 0;
              if (curPadRight < 62 && el.getAttribute('data-gh-header-padded') !== 'true') {
                el.setAttribute('data-gh-header-padded', 'true');
                el.style.setProperty('padding-right', '64px', 'important');
              }
            }
          } else if (el.getAttribute('data-gh-header-padded') === 'true') {
            el.removeAttribute('data-gh-header-padded');
            el.style.removeProperty('padding-right');
          }
        });
      } catch (e) {
        // Ignore transient DOM errors
      }
    };

    upgradeExistingCloseButtonsAndModals();

    const observer = new MutationObserver(() => {
      upgradeExistingCloseButtonsAndModals();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    window.addEventListener('resize', upgradeExistingCloseButtonsAndModals);
    window.addEventListener('scroll', upgradeExistingCloseButtonsAndModals, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', upgradeExistingCloseButtonsAndModals);
      window.removeEventListener('scroll', upgradeExistingCloseButtonsAndModals);
    };
  }, [location.pathname]);

  // Do not show fallback button on root LandingPage unless a modal is open
  const isRootLanding = location.pathname === '/' || location.pathname === '/home';

  return (
    <>
      <style>{`
        .gh-red-close-btn {
          width: 38px !important;
          height: 38px !important;
          min-width: 38px !important;
          min-height: 38px !important;
          max-width: 38px !important;
          max-height: 38px !important;
          border-radius: 6px !important;
          border: 2px solid #ffffff !important;
          background-color: #9f1239 !important;
          background-image: linear-gradient(180deg, #dc2626 0%, #9f1239 100%) !important;
          color: #ffffff !important;
          font-weight: 900 !important;
          font-size: 1.15rem !important;
          line-height: 1 !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          cursor: pointer !important;
          box-shadow: 0 2px 8px rgba(159, 18, 57, 0.45) !important;
          padding: 0 !important;
          flex-shrink: 0 !important;
          text-decoration: none !important;
          user-select: none !important;
          transition: transform 0.12s ease, box-shadow 0.12s ease, filter 0.12s ease !important;
        }
        .gh-red-close-btn:hover {
          filter: brightness(1.1) !important;
          transform: scale(1.04) !important;
          box-shadow: 0 4px 12px rgba(220, 38, 38, 0.6) !important;
        }
        .gh-red-close-btn:active {
          transform: scale(0.96) !important;
        }
        @media print {
          .gh-red-close-btn {
            display: none !important;
          }
        }
      `}</style>

      {!hasTopRightHeaderBtn && !isRootLanding && (
        <button
          type="button"
          onClick={handleGlobalPageClose}
          title="Close Current Window / Return to Previous Screen (மூடு)"
          aria-label="Close Window"
          data-gh-red-close="true"
          data-gh-global-fallback="true"
          className="gh-red-close-btn no-print"
          style={{
            position: 'fixed',
            top: '10px',
            right: '12px',
            zIndex: 99998
          }}
        >
          ✕
        </button>
      )}
    </>
  );
}

export default RedCloseButton;
