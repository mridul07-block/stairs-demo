export const metadata = { title: 'Stairs hosting test', robots: { index: false } };
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
