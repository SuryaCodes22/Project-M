import React, { useState, useEffect, useMemo } from "react";
import { motion } from "framer-motion";

export const MatrixText = ({
    text = "HelloWorld!",
    className = "",
    decodeSpeed = 70, // Time to lock in each letter (ms)
    scrambleSpeed = 40, // Time between random character shuffles (ms)
    staticDelay = 8000, // Time to remain readable before looping (ms)
}) => {
    const [lockedIndex, setLockedIndex] = useState(0);
    const [scrambledText, setScrambledText] = useState(text.split(""));

    const getRandomChar = () => (Math.random() > 0.5 ? "1" : "0");

    useEffect(() => {
        let shuffleInterval;
        let decodeInterval;
        let loopTimeout;

        if (lockedIndex < text.length) {
            // Rapidly shuffle characters that aren't locked yet
            shuffleInterval = setInterval(() => {
                setScrambledText((prev) => 
                    prev.map((char, i) => {
                        if (i < lockedIndex) return text[i];
                        if (text[i] === " ") return " ";
                        return getRandomChar();
                    })
                );
            }, scrambleSpeed);

            // Progressively lock characters in from left to right
            decodeInterval = setInterval(() => {
                setLockedIndex((prev) => prev + 1);
            }, decodeSpeed);
        } else {
            // Finished decoding. Ensure perfectly clean text
            setScrambledText(text.split(""));
            loopTimeout = setTimeout(() => {
                setLockedIndex(0); // Restart the cycle
            }, staticDelay);
        }

        return () => {
            clearInterval(shuffleInterval);
            clearInterval(decodeInterval);
            clearTimeout(loopTimeout);
        };
    }, [lockedIndex, text, decodeSpeed, scrambleSpeed, staticDelay]);

    const motionVariants = useMemo(
        () => ({
            matrix: {
                color: "#38bdf8", // Glowing sky blue
                textShadow: "0 0 12px rgba(56, 189, 248, 0.8)",
                scale: 1.05,
            },
            normal: {
                color: "#dee3e9", // Clean off-white
                textShadow: "0 0 0px rgba(14, 165, 233, 0)",
                scale: 1,
            }
        }),
        []
    );

    return (
        <span className={`inline-flex flex-wrap items-baseline ${className}`}>
            {scrambledText.map((char, index) => {
                const isMatrix = index >= lockedIndex && text[index] !== " ";
                const isSpace = text[index] === " ";
                
                return (
                    <span 
                        key={index} 
                        className="relative inline-flex justify-center"
                    >
                        {/* Invisible target text explicitly reserves exact width */}
                        <span className="invisible font-sans tracking-tight">
                            {isSpace ? "\u00A0" : text[index]}
                        </span>
                        
                        {/* Visible animating character floats exactly over the reserved space */}
                        <motion.span
                            className={`absolute top-0 flex items-center justify-center ${isMatrix ? 'font-mono' : 'font-sans tracking-tight'}`}
                            initial="normal"
                            animate={isMatrix ? "matrix" : "normal"}
                            variants={motionVariants}
                            transition={{
                                duration: 0.1,
                                ease: "easeInOut",
                            }}
                        >
                            {char}
                        </motion.span>
                    </span>
                );
            })}
        </span>
    );
};
