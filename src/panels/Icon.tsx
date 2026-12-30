const paths = {
  run: 'M7 4.5v15l12-7.5Z',
  step: 'M6 4.5v15l9.5-7.5ZM19 5v14',
  guide: 'M12 6.5C10 5 7 4.5 3.5 4.5v14c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-14c-3.5 0-6.5.5-8.5 2Zm0 0v14',
  night: 'M20 14.6A8.6 8.6 0 0 1 9.4 4 8.6 8.6 0 1 0 20 14.6Z',
  close: 'M6 6l12 12M18 6L6 18',
}

/** A small line icon. The words beside it, or on its button, say what it’s for. */
export const Icon = ({ name }: { name: keyof typeof paths }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
)
