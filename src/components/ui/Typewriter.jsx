import React, { useEffect, useState } from "react"

export function Typewriter({
  words,
  speed = 100,
  delayBetweenWords = 4000,
  cursor = true,
  cursorChar = "|",
  className = "",
  initialDelay = 0,
  loop = true,
  hideCursorOnComplete = false,
}) {
  const [displayText, setDisplayText] = useState("")
  const [isDeleting, setIsDeleting] = useState(false)
  const [wordIndex, setWordIndex] = useState(0)
  const [charIndex, setCharIndex] = useState(0)
  const [showCursor, setShowCursor] = useState(true)
  const [hasStarted, setHasStarted] = useState(initialDelay === 0)

  const currentWord = words[wordIndex]
  const isComplete = !loop && wordIndex === words.length - 1 && charIndex === currentWord.length;

  useEffect(() => {
    if (initialDelay > 0) {
      const timer = setTimeout(() => {
        setHasStarted(true)
      }, initialDelay)
      return () => clearTimeout(timer)
    }
  }, [initialDelay])

  useEffect(() => {
    if (!hasStarted) return;
    const timeout = setTimeout(
      () => {
        // Typing logic
        if (!isDeleting) {
          if (charIndex < currentWord.length) {
            setDisplayText(currentWord.substring(0, charIndex + 1))
            setCharIndex(charIndex + 1)
          } else {
            // Word is complete, check if we should loop
            if (!loop && wordIndex === words.length - 1) {
              return; // Stop typing permanently
            }
            setTimeout(() => {
              setIsDeleting(true)
            }, delayBetweenWords)
          }
        } else {
          // Deleting logic
          if (charIndex > 0) {
            setDisplayText(currentWord.substring(0, charIndex - 1))
            setCharIndex(charIndex - 1)
          } else {
            // Word is deleted, move to next word
            setIsDeleting(false)
            setWordIndex((prev) => (prev + 1) % words.length)
          }
        }
      },
      isDeleting ? speed / 2 : speed,
    )

    return () => clearTimeout(timeout)
  }, [charIndex, currentWord, isDeleting, speed, delayBetweenWords, wordIndex, words, hasStarted, loop])

  // Cursor blinking effect
  useEffect(() => {
    if (!cursor) return

    const cursorInterval = setInterval(() => {
      setShowCursor((prev) => !prev)
    }, 500)

    return () => clearInterval(cursorInterval)
  }, [cursor])

  return (
    <div className={`inline-block ${className}`}>
      <span>
        {displayText}
        {cursor && hasStarted && !(hideCursorOnComplete && isComplete) && (
          <span className="ml-[2px] transition-opacity duration-75 text-[#0ea5e9]" style={{ opacity: showCursor ? 1 : 0 }}>
            {cursorChar}
          </span>
        )}
      </span>
    </div>
  )
}
