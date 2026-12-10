import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../utils/autoFixSupport', () => ({ useAutoFixSupport: () => null, autoFixUnavailableReason: () => null }));
import ScreenReaderModule from './ScreenReaderModule';

const result = {
  testType: 'screen-reader',
  url: 'https://example.com',
  metadata: {
    title: 'Example',
    checks: [{ id: 'controls-named', label: 'Every control has a name a screen reader can say', passed: false }],
    issues: [
      { type: 'unnamed_control', role: 'button', severity: 'error', message: 'A button has no name', html: '<button></button>' },
      { type: 'dialog_no_escape', severity: 'warning', message: 'Escape doesn’t close the dialog', html: '<div role="dialog"></div>', screenshot: 'AAAA' },
    ],
    dialogs: [{ trigger: 'Sign in', name: 'Sign in', focusMoved: true, modal: true, focusKept: false, escapeCloses: true, focusReturned: true }],
    readingList: [{ role: 'heading', level: 1, name: 'Welcome' }, { role: 'button', name: '' }],
    errors: [],
  },
};

describe('ScreenReaderModule', () => {
  it('shows issues, the dialog table and the reading list', () => {
    render(<ScreenReaderModule result={result} />);
    expect(screen.getByText('A button has no name')).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: /Sign in/ })).toBeInTheDocument();
    expect(screen.getAllByLabelText('No')).toHaveLength(1); // only "Tab stays inside" failed
    expect(screen.getByText('Welcome')).toBeInTheDocument();
    expect(screen.getByText('(no name)')).toBeInTheDocument();
  });

  it('opens an issue like a page-scan violation: fix steps, before/after code, screenshot', () => {
    render(<ScreenReaderModule result={result} />);
    fireEvent.click(screen.getByText('Escape doesn’t close the dialog'));
    expect(screen.getByText('Close the dialog on the Escape key.')).toBeInTheDocument();
    expect(screen.getByText('Before')).toBeInTheDocument();
    expect(screen.getByText('After')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Affected elements/ }));
    expect(screen.getByRole('button', { name: 'View screenshot' })).toBeInTheDocument();
  });

  it('shows the error card when the page could not load', () => {
    render(<ScreenReaderModule result={{ testType: 'screen-reader', metadata: { errors: ['Blocked'], checks: [] } }} />);
    expect(screen.getByText(/Blocked/)).toBeInTheDocument();
  });
});
