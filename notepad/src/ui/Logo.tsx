/** The SpeakLeaf mark: a leaf with sound bars. The bars are holes, and the green is lighter on dark pages. */
export const Logo = ({ size }: { size: number }) => (
  <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden className="shrink-0 fill-[light-dark(#0f9d58,#3ecf7a)]">
    <path
      fillRule="evenodd"
      d="M53 7H31A24 24 0 0 0 7 31V53a4 4 0 0 0 4 4H33A24 24 0 0 0 57 33V11a4 4 0 0 0-4-4zM17 28a3 3 0 0 1 6 0V36a3 3 0 0 1-6 0zM29 20a3 3 0 0 1 6 0V44a3 3 0 0 1-6 0zM41 28a3 3 0 0 1 6 0V36a3 3 0 0 1-6 0z"
    />
  </svg>
);
