import Link from "next/link";
export default function NotFound() {
  return (
    <div className="grid min-h-[60vh] place-items-center text-center px-4">
      <div><p className="eyebrow">404</p><h1 className="h-display mt-3 text-4xl">This page is still a secret</h1>
      <Link href="/" className="btn-primary mt-8">Back to home</Link></div>
    </div>
  );
}
  