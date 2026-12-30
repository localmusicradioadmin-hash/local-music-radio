import SyncedRadioPlayer from "../components/SyncedRadioPlayer";

export default function Home() {
  return (
    <main className="min-h-screen bg-black text-white">

      {/* HEADER */}
      <header className="border-b border-red-600 p-6">
        <h1 className="text-3xl font-bold text-red-500">
          LOCAL MUSIC RADIO
        </h1>

        <p className="mt-2 text-gray-400">
          Your Music. Your Artists. Your Station.
        </p>
      </header>

      {/* NAVIGATION */}
      <nav className="flex flex-wrap gap-6 bg-gray-900 p-5">

        <a href="/" className="hover:text-red-500">
          HOME
        </a>

        <a href="#live" className="hover:text-red-500">
          LISTEN LIVE
        </a>

        <a href="/artists" className="hover:text-red-500">
          ARTISTS
        </a>

        <a href="#releases" className="hover:text-red-500">
          NEW RELEASES
        </a>

        <a href="/my-music" className="hover:text-red-500">
          MY MUSIC
        </a>

      </nav>

      {/* HERO */}
      <section className="p-12 text-center">
        <h2 className="text-4xl font-bold">
          WELCOME TO LOCAL MUSIC RADIO
        </h2>

        <p className="mt-4 text-gray-400">
          Discover the hottest independent artists in your city.
        </p>
      </section>

      {/* LIVE RADIO */}
      <section id="live" className="bg-gray-900 p-10">

        <h2 className="mb-6 text-3xl font-bold text-red-500">
          🔴 LISTEN LIVE
        </h2>

        {/* CITY TABS */}
        <div className="mb-8 flex gap-4">
          <button
            type="button"
            className="rounded-lg bg-red-600 px-6 py-3 font-bold"
          >
            MONROE, LA
          </button>
        </div>

        {/* SYNCHRONIZED RADIO PLAYER */}
        <div className="rounded-xl bg-black p-6 text-center md:p-10">

          <h3 className="text-2xl font-bold">
            MONROE LIVE RADIO
          </h3>

          <p className="mt-3 text-gray-400">
            Your city's music. Your city's artists.
          </p>

          <div className="mt-8">
            <SyncedRadioPlayer />
          </div>

        </div>
      </section>

      {/* ARTISTS */}
      <section id="artists" className="p-10">

        <h2 className="text-3xl font-bold">
          FEATURED LOCAL ARTISTS
        </h2>

        <p className="mt-4 text-gray-400">
          Discover talented artists from Monroe, Louisiana.
        </p>

      </section>

      {/* RELEASES */}
      <section id="releases" className="bg-gray-900 p-10">

        <h2 className="text-3xl font-bold">
          NEW RELEASES
        </h2>

        <p className="mt-4 text-gray-400">
          The latest music from your favorite local artists.
        </p>

      </section>

      {/* MY MUSIC */}
      <section id="music" className="p-10">

        <h2 className="text-3xl font-bold">
          MY MUSIC
        </h2>

        <p className="mt-4 text-gray-400">
          Your favorite songs and personal playlists.
        </p>

        <a
          href="/my-music"
          className="mt-5 inline-block rounded-lg bg-red-600 px-6 py-3 font-bold hover:bg-red-700"
        >
          OPEN MY MUSIC
        </a>

      </section>

      {/* FOOTER */}
      <footer className="border-t border-gray-800 p-6 text-center">

        <p className="text-gray-500">
          © 2026 LOCAL MUSIC RADIO
        </p>

      </footer>

    </main>
  );
}