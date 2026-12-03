import {useState} from 'react'
import reactLogo from '../images/icon.png'

export default function ActionApp() {
  const [count, setCount] = useState(0)

  return (
    <header>
      <h1>
        <img
          className="react"
          src={reactLogo}
          alt="The React logo"
          width="72px"
        />
        <br />
        Welcome to your React Action Extension.
      </h1>
      <p>
        Learn more in the{' '}
        <a
          href="https://extension.js.org"
          target="_blank"
          rel="noopener noreferrer"
        >
          Extension.js docs
        </a>
        .
      </p>
      <button
        className="counter"
        type="button"
        onClick={() => setCount((value) => value + 1)}
      >
        Clicked {count} {count === 1 ? 'time' : 'times'}
      </button>
      <p className="edit-hint">
        Edit <code>src/action/ActionApp.tsx</code> and save to see your changes.
      </p>
    </header>
  )
}
