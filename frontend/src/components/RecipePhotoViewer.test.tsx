import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RecipePhotoViewer, type RecipePhotoViewerEditing } from './RecipePhotoViewer';
import type { RecipeImage } from '../lib/recipeImage';
import { t } from '../i18n';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const A = { url: 'https://example.com/a.jpg', focus_x: 20, focus_y: 30 };
const B = { url: 'https://example.com/b.jpg', focus_x: 50, focus_y: 50 };
const C = { url: 'https://example.com/c.jpg', focus_x: 50, focus_y: 50 };

const counter = () => screen.getByTestId('recipe-photo-viewer-counter').textContent;
const scroller = () => screen.getByTestId('recipe-photo-viewer-scroller');

function editing(overrides: Partial<RecipePhotoViewerEditing> = {}): RecipePhotoViewerEditing {
  return {
    canAdd: true,
    uploading: false,
    error: null,
    covered: false,
    onAdd: vi.fn(),
    onFrame: vi.fn(),
    onMakeMain: vi.fn(),
    onRemove: vi.fn(),
    ...overrides,
  };
}

function setWidth(width: number) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
}

function scrollTo(left: number) {
  scroller().scrollLeft = left;
  fireEvent.scroll(scroller());
}

function renderViewer(images: RecipeImage[], props: { startIndex?: number; editing?: RecipePhotoViewerEditing; onClose?: () => void } = {}) {
  const onClose = props.onClose ?? vi.fn();
  const view = render(
    <RecipePhotoViewer images={images} startIndex={props.startIndex ?? 0} alt="Pasta" onClose={onClose} editing={props.editing} />,
  );
  const rerender = (next: RecipeImage[], nextEditing = props.editing) =>
    view.rerender(<RecipePhotoViewer images={next} startIndex={props.startIndex ?? 0} alt="Pasta" onClose={onClose} editing={nextEditing} />);
  return { onClose, rerender };
}

describe('RecipePhotoViewer', () => {
  it('shows every whole photo with a counter and scrolls to the tapped one', () => {
    setWidth(400);
    renderViewer([A, B, C], { startIndex: 1 });

    const photos = screen.getAllByRole('img');
    expect(photos.map(photo => photo.getAttribute('src'))).toEqual([A.url, B.url, C.url]);
    expect(photos[1].getAttribute('alt')).toBe(t('recipeDetails.photoOf', { name: 'Pasta', index: 2, count: 3 }));
    expect(photos[0].className).toContain('object-contain');
    expect(counter()).toBe('2/3');
    expect(scroller().scrollLeft).toBe(400);
    expect(screen.getAllByTestId('recipe-photo-viewer-dot')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: t('recipePhotoViewer.add') })).toBeNull();
    expect(screen.queryByRole('button', { name: t('recipePhotoViewer.frame') })).toBeNull();
  });

  it('follows swiping and moves with the arrow buttons and keys', () => {
    setWidth(400);
    renderViewer([A, B, C]);

    scrollTo(810);
    expect(counter()).toBe('3/3');
    expect(screen.getByRole('button', { name: t('recipePhotoViewer.next') }).hasAttribute('disabled')).toBe(true);
    scrollTo(790);
    expect(counter()).toBe('3/3');

    fireEvent.click(screen.getByRole('button', { name: t('recipePhotoViewer.previous') }));
    expect(counter()).toBe('2/3');
    expect(scroller().scrollLeft).toBe(400);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowLeft' });
    expect(counter()).toBe('1/3');
    expect(screen.getByRole('button', { name: t('recipePhotoViewer.previous') }).hasAttribute('disabled')).toBe(true);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowLeft' });
    expect(counter()).toBe('1/3');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('button', { name: t('recipePhotoViewer.next') }));
    expect(counter()).toBe('3/3');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' });
    expect(counter()).toBe('3/3');
  });

  it('ignores scrolling before the viewer has a width and hides the counter for one photo', () => {
    renderViewer([A]);

    fireEvent.scroll(scroller());

    expect(screen.queryByTestId('recipe-photo-viewer-counter')).toBeNull();
    expect(screen.queryByTestId('recipe-photo-viewer-dot')).toBeNull();
    expect(screen.getByRole('img').getAttribute('alt')).toBe('Pasta');
  });

  it('closes with the close button and the escape key', () => {
    const { onClose } = renderViewer([A, B]);

    fireEvent.click(screen.getByRole('button', { name: t('recipePhotoViewer.close') }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('runs the photo actions on the shown photo', () => {
    setWidth(400);
    const actions = editing();
    renderViewer([A, B, C], { startIndex: 2, editing: actions });

    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('recipePhotoViewer.add')) }));
    fireEvent.click(screen.getByRole('button', { name: t('recipePhotoViewer.frame') }));
    fireEvent.click(screen.getByRole('button', { name: t('recipePhoto.makeMain') }));
    fireEvent.click(screen.getByRole('button', { name: t('recipePhotoViewer.remove') }));

    expect(actions.onAdd).toHaveBeenCalledOnce();
    expect(actions.onFrame).toHaveBeenCalledWith(2);
    expect(actions.onMakeMain).toHaveBeenCalledWith(2);
    expect(actions.onRemove).toHaveBeenCalledWith(2);
  });

  it('marks the main photo instead of offering to make it main', () => {
    renderViewer([A, B], { editing: editing() });

    const main = screen.getByRole('button', { name: t('recipeForm.photoMain') });

    expect(main.hasAttribute('disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: t('recipePhoto.makeMain') })).toBeNull();
  });

  it('hides adding at the photo limit and shows the upload in progress', () => {
    const { rerender } = renderViewer([A, B, C], { editing: editing({ canAdd: false }) });
    expect(screen.queryByRole('button', { name: new RegExp(t('recipePhotoViewer.add')) })).toBeNull();

    rerender([A, B], editing({ canAdd: false, uploading: true }));

    const uploading = screen.getByRole('button', { name: t('recipeForm.photoUploading') });
    expect(uploading.hasAttribute('disabled')).toBe(true);
  });

  it('keeps showing the same photo when the order changes and jumps to a newly added one', () => {
    setWidth(400);
    const { rerender } = renderViewer([A, B], { startIndex: 1, editing: editing() });

    rerender([B, A]);
    expect(counter()).toBe('1/2');
    expect(scroller().scrollLeft).toBe(0);

    rerender([B, A, C]);
    expect(counter()).toBe('3/3');
    expect(scroller().scrollLeft).toBe(800);
  });

  it('shows a neighbour when the shown photo is removed', () => {
    setWidth(400);
    const { rerender } = renderViewer([A, B, C], { startIndex: 2, editing: editing() });

    rerender([A, B]);

    expect(counter()).toBe('2/2');
    expect(screen.getAllByRole('img').map(photo => photo.getAttribute('src'))).toEqual([A.url, B.url]);
  });
});

describe('RecipePhotoViewer focus', () => {
  it('moves focus into the preview, keeps it there and gives it back on close', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const { unmount } = render(<RecipePhotoViewer images={[A]} startIndex={0} alt="Pasta" onClose={vi.fn()} editing={editing()} />);
    const dialog = screen.getByRole('dialog');
    const remove = screen.getByRole('button', { name: t('recipePhotoViewer.remove') });

    expect(document.activeElement).toBe(dialog);
    remove.focus();
    fireEvent.keyDown(remove, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: t('recipePhotoViewer.close') }));

    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('ignores keys and swipes while a sheet covers it', () => {
    const onClose = vi.fn();
    render(<RecipePhotoViewer images={[A, B]} startIndex={0} alt="Pasta" onClose={onClose} editing={editing({ covered: true })} />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('recipe-photo-viewer-scroller').closest('[inert]')).not.toBeNull();
  });

  it('shows why a photo was not added', () => {
    renderViewer([A], { editing: editing({ error: 'Too big' }) });

    expect(screen.getByRole('alert').textContent).toBe('Too big');
  });
});
