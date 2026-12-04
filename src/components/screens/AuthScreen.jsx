import React, { useState, useMemo, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { cn } from "../../lib/utils";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import api from "../../lib/axios";

export const CanvasRevealEffect = ({
  animationSpeed = 10,
  opacities = [0.3, 0.3, 0.3, 0.5, 0.5, 0.5, 0.8, 0.8, 0.8, 1],
  colors = [[0, 255, 255]],
  containerClassName,
  dotSize,
  showGradient = true,
  reverse = false,
}) => {
  return (
    <div className={cn("h-full relative w-full", containerClassName)}>
      <div className="h-full w-full">
        <DotMatrix
          colors={colors ?? [[0, 255, 255]]}
          dotSize={dotSize ?? 3}
          opacities={
            opacities ?? [0.3, 0.3, 0.3, 0.5, 0.5, 0.5, 0.8, 0.8, 0.8, 1]
          }
          shader={`
            ${reverse ? 'u_reverse_active' : 'false'}_;
            animation_speed_factor_${animationSpeed.toFixed(1)}_;
          `}
          center={["x", "y"]}
        />
      </div>
      {showGradient && (
         <div className="absolute inset-0 bg-gradient-to-t from-background to-transparent" />
      )}
    </div>
  );
};

const DotMatrix = ({
  colors = [[0, 0, 0]],
  opacities = [0.04, 0.04, 0.04, 0.04, 0.04, 0.08, 0.08, 0.08, 0.08, 0.14],
  totalSize = 20,
  dotSize = 2,
  shader = "",
  center = ["x", "y"],
}) => {
  const uniforms = React.useMemo(() => {
    let colorsArray = [
      colors[0],
      colors[0],
      colors[0],
      colors[0],
      colors[0],
      colors[0],
    ];
    if (colors.length === 2) {
      colorsArray = [
        colors[0],
        colors[0],
        colors[0],
        colors[1],
        colors[1],
        colors[1],
      ];
    } else if (colors.length === 3) {
      colorsArray = [
        colors[0],
        colors[0],
        colors[1],
        colors[1],
        colors[2],
        colors[2],
      ];
    }
    return {
      u_colors: {
        value: colorsArray.map((color) => [
          color[0] / 255,
          color[1] / 255,
          color[2] / 255,
        ]),
        type: "uniform3fv",
      },
      u_opacities: {
        value: opacities,
        type: "uniform1fv",
      },
      u_total_size: {
        value: totalSize,
        type: "uniform1f",
      },
      u_dot_size: {
        value: dotSize,
        type: "uniform1f",
      },
      u_reverse: {
        value: shader.includes("u_reverse_active") ? 1 : 0,
        type: "uniform1i",
      },
      // how fast the dots appear / disappear (it used to be fixed in the shader at 0.5)
      u_speed: {
        value: Number(shader.match(/animation_speed_factor_([\d.]+)_/)?.[1]) || 0.5,
        type: "uniform1f",
      },
    };
  }, [colors, opacities, totalSize, dotSize, shader]);

  return (
    <Shader
      source={`
        precision mediump float;
        in vec2 fragCoord;

        uniform float u_time;
        uniform float u_opacities[10];
        uniform vec3 u_colors[6];
        uniform float u_total_size;
        uniform float u_dot_size;
        uniform vec2 u_resolution;
        uniform int u_reverse;
        uniform float u_speed;

        out vec4 fragColor;

        float PHI = 1.61803398874989484820459;
        float random(vec2 xy) {
            return fract(tan(distance(xy * PHI, xy) * 0.5) * xy.x);
        }
        float map(float value, float min1, float max1, float min2, float max2) {
            return min2 + (value - min1) * (max2 - min2) / (max1 - min1);
        }

        void main() {
            vec2 st = fragCoord.xy;
            ${
              center.includes("x")
                ? "st.x -= abs(floor((mod(u_resolution.x, u_total_size) - u_dot_size) * 0.5));"
                : ""
            }
            ${
              center.includes("y")
                ? "st.y -= abs(floor((mod(u_resolution.y, u_total_size) - u_dot_size) * 0.5));"
                : ""
            }

            float opacity = step(0.0, st.x);
            opacity *= step(0.0, st.y);

            vec2 st2 = vec2(int(st.x / u_total_size), int(st.y / u_total_size));

            float frequency = 5.0;
            float show_offset = random(st2); 
            float rand = random(st2 * floor((u_time / frequency) + show_offset + frequency));
            opacity *= u_opacities[int(rand * 10.0)];
            opacity *= 1.0 - step(u_dot_size / u_total_size, fract(st.x / u_total_size));
            opacity *= 1.0 - step(u_dot_size / u_total_size, fract(st.y / u_total_size));

            vec3 color = u_colors[int(show_offset * 6.0)];

            float animation_speed_factor = u_speed;
            vec2 center_grid = u_resolution / 2.0 / u_total_size;
            float dist_from_center = distance(center_grid, st2);

            float timing_offset_intro = dist_from_center * 0.01 + (random(st2) * 0.15);

            float max_grid_dist = distance(center_grid, vec2(0.0, 0.0));
            float timing_offset_outro = (max_grid_dist - dist_from_center) * 0.02 + (random(st2 + 42.0) * 0.2);

            float current_timing_offset;
            if (u_reverse == 1) {
                current_timing_offset = timing_offset_outro;
                 opacity *= 1.0 - step(current_timing_offset, u_time * animation_speed_factor);
                 opacity *= clamp((step(current_timing_offset + 0.1, u_time * animation_speed_factor)) * 1.25, 1.0, 1.25);
            } else {
                current_timing_offset = timing_offset_intro;
                 opacity *= step(current_timing_offset, u_time * animation_speed_factor);
                 opacity *= clamp((1.0 - step(current_timing_offset + 0.1, u_time * animation_speed_factor)) * 1.25, 1.0, 1.25);
            }

            fragColor = vec4(color, opacity);
            fragColor.rgb *= fragColor.a; 
        }`}
      uniforms={uniforms}
      maxFps={60}
    />
  );
};


const ShaderMaterial = ({
  source,
  uniforms,
}) => {
  const { size } = useThree();
  const ref = useRef(null);
  const timeOffsetRef = useRef(0);
  const prevReverseRef = useRef(null);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const timestamp = clock.getElapsedTime();

    const material = ref.current.material;
    
    if (material.uniforms.u_reverse) {
      const currentReverse = material.uniforms.u_reverse.value;
      if (prevReverseRef.current !== null && prevReverseRef.current !== currentReverse) {
        timeOffsetRef.current = timestamp;
      }
      prevReverseRef.current = currentReverse;
    }

    const timeLocation = material.uniforms.u_time;
    timeLocation.value = timestamp - timeOffsetRef.current;
  });

  const getUniforms = () => {
    const preparedUniforms = {};

    for (const uniformName in uniforms) {
      const uniform = uniforms[uniformName];

      switch (uniform.type) {
        case "uniform1f":
          preparedUniforms[uniformName] = { value: uniform.value, type: "1f" };
          break;
        case "uniform1i":
          preparedUniforms[uniformName] = { value: uniform.value, type: "1i" };
          break;
        case "uniform3f":
          preparedUniforms[uniformName] = {
            value: new THREE.Vector3().fromArray(uniform.value),
            type: "3f",
          };
          break;
        case "uniform1fv":
          preparedUniforms[uniformName] = { value: uniform.value, type: "1fv" };
          break;
        case "uniform3fv":
          preparedUniforms[uniformName] = {
            value: uniform.value.map((v) =>
              new THREE.Vector3().fromArray(v)
            ),
            type: "3fv",
          };
          break;
        case "uniform2f":
          preparedUniforms[uniformName] = {
            value: new THREE.Vector2().fromArray(uniform.value),
            type: "2f",
          };
          break;
        default:
          console.error(`Invalid uniform type for '${uniformName}'.`);
          break;
      }
    }

    preparedUniforms["u_time"] = { value: 0, type: "1f" };
    preparedUniforms["u_resolution"] = {
      value: new THREE.Vector2(size.width * 2, size.height * 2),
    }; 
    return preparedUniforms;
  };

  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: `
      precision mediump float;
      in vec2 coordinates;
      uniform vec2 u_resolution;
      out vec2 fragCoord;
      void main(){
        float x = position.x;
        float y = position.y;
        gl_Position = vec4(x, y, 0.0, 1.0);
        fragCoord = (position.xy + vec2(1.0)) * 0.5 * u_resolution;
        fragCoord.y = u_resolution.y - fragCoord.y;
      }
      `,
      fragmentShader: source,
      uniforms: getUniforms(),
      glslVersion: THREE.GLSL3,
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
    });
  }, [size.width, size.height, source]);

  useEffect(() => {
    if (ref.current && ref.current.material) {
      const mat = ref.current.material;
      const prepared = getUniforms();
      for (const key in prepared) {
        if (mat.uniforms[key] && key !== "u_time" && key !== "u_resolution") {
          mat.uniforms[key].value = prepared[key].value;
        }
      }
    }
  }, [uniforms]);

  return (
    <mesh ref={ref}>
      <planeGeometry args={[2, 2]} />
      <primitive object={material} attach="material" />
    </mesh>
  );
};

const Shader = ({ source, uniforms, maxFps = 60 }) => {
  return (
    <Canvas className="absolute inset-0 h-full w-full">
      <ShaderMaterial source={source} uniforms={uniforms} maxFps={maxFps} />
    </Canvas>
  );
};

export default function AuthScreen({ className }) {
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const initialMode = searchParams.get('mode') === 'signup' ? 'signup' : 'signin';

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [flowType, setFlowType] = useState(initialMode); // "signin" | "signup" | "forgot"
  const [step, setStep] = useState("email"); // "email" | "password" | "code" | "reset" | "success"
  const [code, setCode] = useState(["", "", "", "", "", ""]);
  const codeInputRefs = useRef([]);
  const [reverseCanvasVisible, setReverseCanvasVisible] = useState(false);
  const navigate = useNavigate();
  const { login, startSession } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [codeError, setCodeError] = useState("");
  const [codeInfo, setCodeInfo] = useState("");
  const [isVerifyingCode, setIsVerifyingCode] = useState(false);

  // First readable message from a DRF error response
  const apiErrorMessage = (err, fallback) => {
    const data = err?.response?.data;
    if (err?.response?.status === 429) return "Too many attempts. Please wait a minute and try again.";
    if (!data || typeof data !== "object") return fallback;
    const first = data.detail || data.code || data.password || data.display_name || data.email || Object.values(data)[0];
    return Array.isArray(first) ? first[0] : (typeof first === "string" ? first : fallback);
  };

  // Sign-up and password-reset codes are "emailed"; in development they appear in the Django server console.
  const requestCode = async () => {
    if (flowType === "signup") {
      await api.post('/auth/signup/start/', { email, password, display_name: displayName });
    } else {
      await api.post('/auth/password/forgot/', { email });
    }
  };

  const handleResendCode = async () => {
    setCodeError("");
    try {
      await requestCode();
      setCode(["", "", "", "", "", ""]);
      setCodeInfo("A new code was sent.");
      codeInputRefs.current[0]?.focus();
    } catch (err) {
      setCodeError(apiErrorMessage(err, "Couldn't send a new code. Try again."));
    }
  };

  const submitCode = async (digits) => {
    const value = digits.join("");
    if (value.length !== 6 || isVerifyingCode) return;
    setCodeError("");
    setCodeInfo("Checking code...");
    setIsVerifyingCode(true);
    try {
      if (flowType === "forgot") {
        await api.post('/auth/password/check-code/', { email, code: value });
        setCodeInfo("");
        setStep("reset");
        setPassword("");
      } else {
        const res = await api.post('/auth/signup/verify/', { email, password, display_name: displayName, code: value });
        await startSession(res.data);
        triggerSuccess();
      }
    } catch (err) {
      setCodeInfo("");
      setCodeError(apiErrorMessage(err, "That code didn't work. Try again."));
      setCode(["", "", "", "", "", ""]);
      codeInputRefs.current[0]?.focus();
    } finally {
      setIsVerifyingCode(false);
    }
  };

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    setEmailError("");
    if (email) {
      if (flowType === "forgot") {
        try {
          await requestCode();
          setCodeError("");
          setCodeInfo("");
          setStep("code");
        } catch (err) {
          setEmailError(apiErrorMessage(err, "Couldn't send a code. Try again."));
        }
      } else if (flowType === "signin") {
        try {
          const res = await api.post('/users/check_email/', { email });
          if (res.data.exists) {
            setStep("password");
            setPasswordError("");
          } else {
            setEmailError("Account not found. Please sign up instead.");
          }
        } catch {
          setEmailError("Error verifying email. Try again.");
        }
      } else if (flowType === "signup") {
        try {
          const res = await api.post('/users/check_email/', { email });
          if (!res.data.exists) {
            setStep("password");
            setPasswordError("");
          } else {
            setEmailError("Account already exists. Please sign in.");
          }
        } catch {
          setEmailError("Error verifying email. Try again.");
        }
      }
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (password) {
      if (flowType === "signup") {
        setPasswordError("");
        try {
          await requestCode();
          setCodeError("");
          setCodeInfo("");
          setStep("code");
        } catch (err) {
          setPasswordError(apiErrorMessage(err, "Couldn't create your account. Try again."));
        }
      } else {
        const success = await login(email, password);
        if (success) {
          triggerSuccess();
        } else {
          setPasswordError("Incorrect password");
          setPassword(""); // Clear password field on error
        }
      }
    }
  };

  const handleResetSubmit = (e) => {
    e.preventDefault();
    if (password) {
      setStep("reset-confirm");
    }
  };

  const handleResetConfirmSubmit = async (e) => {
    e.preventDefault();
    if (confirmPassword) {
      if (password !== confirmPassword) {
        setPasswordError("Passwords do not match");
        return;
      }
      setPasswordError("");
      try {
        const res = await api.post('/auth/password/reset/', { email, code: code.join(""), password });
        await startSession(res.data);
        triggerSuccess();
      } catch (err) {
        setPasswordError(apiErrorMessage(err, "Couldn't reset your password. Try again."));
        if (err?.response?.data?.password) {
          setConfirmPassword("");
          setStep("reset");
        }
      }
    }
  };

  const triggerSuccess = () => {
    setReverseCanvasVisible(true);
    setTimeout(() => {
      setStep("success");
    }, 300);
  };

  useEffect(() => {
    if (step === "code") {
      setTimeout(() => {
        codeInputRefs.current[0]?.focus();
      }, 500);
    }
  }, [step]);

  const handleCodeChange = (index, value) => {
    if (value.length <= 1) {
      const newCode = [...code];
      newCode[index] = value;
      setCode(newCode);
      
      if (value && index < 5) {
        codeInputRefs.current[index + 1]?.focus();
      }
      
      if (value) setCodeError("");

      if (index === 5 && value) {
        const isComplete = newCode.every(digit => digit.length === 1);
        if (isComplete) {
          submitCode(newCode);
        }
      }
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === "Backspace" && !code[index] && index > 0) {
      codeInputRefs.current[index - 1]?.focus();
    }
  };

  const handleBackClick = () => {
    if (step === "password") setStep("email");
    if (step === "code") {
      if (flowType === "forgot") setStep("email");
      else setStep("password");
    }
    if (step === "reset") setStep("code");
    if (step === "reset-confirm") setStep("reset");
    
    setCode(["", "", "", "", "", ""]);
    if (step === "reset") {
      setConfirmPassword("");
      setPasswordError("");
    }
  };

  const startForgotFlow = () => {
    setFlowType("forgot");
    setStep("email");
  };

  const toggleAuthMode = () => {
    setFlowType(flowType === "signin" ? "signup" : "signin");
    setStep("email");
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4 }}
      className={cn("flex w-full flex-col min-h-screen bg-background relative selection:bg-primary-container selection:text-on-primary-container", className)}
    >
      <div className="absolute inset-0 z-0">
        <div className="absolute inset-0">
          <CanvasRevealEffect
            animationSpeed={reverseCanvasVisible ? 1.2 : 0.9} // expand ~0.6s, close ~0.85s
            containerClassName="bg-background"
            colors={[
              [137, 206, 255],
              [192, 193, 255],
            ]}
            dotSize={6}
            reverse={reverseCanvasVisible}
          />
        </div>
        
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_#0f1418_0%,_transparent_100%)] opacity-80" />
        <div className="absolute top-0 left-0 right-0 h-1/3 bg-gradient-to-b from-background to-transparent" />
      </div>
      
      <div className="relative z-10 flex flex-col flex-1 p-6">
        <button onClick={() => navigate('/')} className="w-10 h-10 flex items-center justify-center rounded-full bg-surface-container border border-outline-variant hover:bg-surface-container-high transition-colors text-on-surface hover:text-primary">
          <ArrowLeft size={20} />
        </button>

        <div className="flex flex-1 flex-col lg:flex-row w-full">
          <div className="flex-1 flex flex-col justify-center items-center w-full">
            <div className="w-full mt-10 max-w-[384px] px-4">
              <AnimatePresence mode="wait">
                {step === "email" ? (
                  <motion.div 
                    key="email-step"
                    initial={{ opacity: 0, x: -100 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -100 }}
                    transition={{ duration: 0.4, ease: "easeOut" }}
                    className="space-y-6 text-center"
                  >
                    <div className="space-y-1">
                      {flowType === "forgot" ? (
                        <>
                          <h1 className="text-[2.5rem] font-bold leading-[1.1] tracking-tight text-on-surface">Reset Password</h1>
                          <p className="text-lg text-on-surface-variant font-light">Enter your email to receive a code</p>
                        </>
                      ) : (
                        <>
                          <h1 className="text-[2.5rem] font-bold leading-[1.1] tracking-tight text-on-surface">
                            {flowType === "signin" ? "Welcome Back" : "Welcome Developer"}
                          </h1>
                          <p className="text-lg text-on-surface-variant font-light">
                            {flowType === "signin" ? "Sign in to Project-M" : "Join the Project-M platform"}
                          </p>
                        </>
                      )}
                    </div>
                    
                    <div className="space-y-4">
                      {flowType !== "forgot" && (
                        <>
                          <button className="backdrop-blur-sm w-full flex items-center justify-center gap-2 bg-surface-container hover:bg-surface-container-high text-on-surface border border-outline-variant rounded-full py-3 px-4 transition-colors">
                            <span className="font-bold text-lg">G</span>
                            <span>{flowType === "signin" ? "Sign in" : "Sign up"} with Google</span>
                          </button>
                          
                          <div className="flex items-center gap-4">
                            <div className="h-px bg-outline-variant flex-1" />
                            <span className="text-on-surface-variant text-sm">or</span>
                            <div className="h-px bg-outline-variant flex-1" />
                          </div>
                        </>
                      )}
                      
                      <form onSubmit={handleEmailSubmit}>
                        <div className="relative">
                          <input 
                            type="email" 
                            placeholder="you@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full backdrop-blur-sm text-on-surface border border-outline-variant bg-surface-container/50 rounded-full py-3 px-4 focus:outline-none focus:border-primary/50 text-center placeholder:text-on-surface-variant/50"
                            required
                          />
                          <button 
                            type="submit"
                            className="absolute right-1.5 top-1.5 text-on-primary-container w-9 h-9 flex items-center justify-center rounded-full bg-primary hover:bg-[#c9e6ff] transition-colors group overflow-hidden"
                          >
                            <span className="relative w-full h-full block overflow-hidden">
                              <span className="absolute inset-0 flex items-center justify-center transition-transform duration-300 group-hover:translate-x-full">
                                →
                              </span>
                              <span className="absolute inset-0 flex items-center justify-center transition-transform duration-300 -translate-x-full group-hover:translate-x-0">
                                →
                              </span>
                            </span>
                          </button>
                        </div>
                        {emailError && (
                          <p className="text-error text-sm font-medium mt-3 text-left pl-4">{emailError}</p>
                        )}
                      </form>
                    </div>

                    {flowType === "forgot" ? (
                      <div className="pt-4">
                        <button 
                          onClick={() => setFlowType("signin")}
                          className="text-sm text-primary hover:underline transition-colors"
                        >
                          Back to Sign In
                        </button>
                      </div>
                    ) : (
                      <div className="pt-10 space-y-4">
                        <p className="text-sm text-on-surface-variant">
                          {flowType === "signin" ? "Don't have an account? " : "Already have an account? "}
                          <button onClick={toggleAuthMode} className="text-primary hover:underline font-medium">
                            {flowType === "signin" ? "Sign up" : "Sign in"}
                          </button>
                        </p>
                        {flowType === "signup" && (
                          <p className="text-xs text-on-surface-variant/60">
                            By signing up, you agree to the <Link to="#" className="underline hover:text-on-surface transition-colors">Terms of Service</Link> and <Link to="#" className="underline hover:text-on-surface transition-colors">Privacy Policy</Link>.
                          </p>
                        )}
                      </div>
                    )}
                  </motion.div>
                ) : step === "password" ? (
                  <motion.div 
                    key="password-step"
                    initial={{ opacity: 0, x: 100 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -100 }}
                    transition={{ duration: 0.4, ease: "easeOut" }}
                    className="space-y-6 text-center"
                  >
                    <div className="space-y-1">
                      <h1 className="text-[2.5rem] font-bold leading-[1.1] tracking-tight text-on-surface">
                        {flowType === "signup" ? "Create Password" : "Enter Password"}
                      </h1>
                      <p className="text-lg text-on-surface-variant font-light">{email}</p>
                    </div>
                    
                    <div className="space-y-4">
                      <form onSubmit={handlePasswordSubmit}>
                        {flowType === "signup" && (
                          <input 
                            type="text"
                            placeholder="Your name"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            maxLength={100}
                            autoComplete="name"
                            className="w-full mb-4 backdrop-blur-sm text-on-surface border border-outline-variant bg-surface-container/50 rounded-full py-3 px-4 focus:outline-none focus:border-primary/50 text-center placeholder:text-on-surface-variant/50"
                            required
                          />
                        )}
                        <div className="relative flex items-center">
                          <input 
                            type={showPassword ? "text" : "password"} 
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="w-full backdrop-blur-sm text-on-surface border border-outline-variant bg-surface-container/50 rounded-full py-3 pl-4 pr-[80px] focus:outline-none focus:border-primary/50 text-center tracking-widest"
                            required
                          />
                          <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="text-on-surface-variant hover:text-on-surface transition-colors p-1"
                            >
                              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                            <button 
                              type="submit"
                              className="text-on-primary-container w-9 h-9 flex items-center justify-center rounded-full bg-primary hover:bg-[#c9e6ff] transition-colors group overflow-hidden"
                            >
                              <span className="relative w-full h-full block overflow-hidden">
                                <span className="absolute inset-0 flex items-center justify-center transition-transform duration-300 group-hover:translate-x-full">
                                  →
                                </span>
                                <span className="absolute inset-0 flex items-center justify-center transition-transform duration-300 -translate-x-full group-hover:translate-x-0">
                                  →
                                </span>
                              </span>
                            </button>
                          </div>
                        </div>
                        {passwordError && (
                          <p className="text-error text-sm font-medium">{passwordError}</p>
                        )}
                      </form>
                    </div>
                    
                    <div className="flex justify-between items-center px-2 pt-2">
                      <button 
                        type="button"
                        onClick={handleBackClick}
                        className="text-sm text-on-surface-variant hover:text-on-surface transition-colors"
                      >
                        ← Back
                      </button>
                      {flowType === "signin" && (
                        <button onClick={startForgotFlow} className="text-sm text-primary hover:underline transition-colors">
                          Forgot Password?
                        </button>
                      )}
                    </div>
                  </motion.div>
                ) : step === "reset" ? (
                  <motion.div 
                    key="reset-step"
                    initial={{ opacity: 0, x: 100 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -100 }}
                    transition={{ duration: 0.4, ease: "easeOut" }}
                    className="space-y-6 text-center"
                  >
                    <div className="space-y-1">
                      <h1 className="text-[2.5rem] font-bold leading-[1.1] tracking-tight text-on-surface">New Password</h1>
                      <p className="text-lg text-on-surface-variant font-light">Set a new password to continue</p>
                    </div>
                    
                    <div className="space-y-4">
                      <form onSubmit={handleResetSubmit} className="space-y-4">
                        <div className="relative flex items-center">
                          <input 
                            type={showPassword ? "text" : "password"} 
                            placeholder="New Password"
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value);
                              setPasswordError("");
                            }}
                            className="w-full backdrop-blur-sm text-on-surface border border-outline-variant bg-surface-container/50 rounded-full py-3 pl-4 pr-[80px] focus:outline-none focus:border-primary/50 text-center tracking-widest placeholder:text-on-surface-variant/50 placeholder:tracking-normal"
                            required
                          />
                          <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="text-on-surface-variant hover:text-on-surface transition-colors p-1"
                            >
                              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                            <button 
                              type="submit"
                              className="text-on-primary-container w-9 h-9 flex items-center justify-center rounded-full bg-primary hover:bg-[#c9e6ff] transition-colors group overflow-hidden"
                            >
                              <span className="relative w-full h-full block overflow-hidden">
                                <span className="absolute inset-0 flex items-center justify-center transition-transform duration-300 group-hover:translate-x-full">
                                  →
                                </span>
                                <span className="absolute inset-0 flex items-center justify-center transition-transform duration-300 -translate-x-full group-hover:translate-x-0">
                                  →
                                </span>
                              </span>
                            </button>
                          </div>
                        </div>
                        {passwordError && (
                          <p className="text-error text-sm font-medium">{passwordError}</p>
                        )}
                      </form>
                    </div>
                  </motion.div>
                ) : step === "reset-confirm" ? (
                  <motion.div 
                    key="reset-confirm-step"
                    initial={{ opacity: 0, x: 100 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -100 }}
                    transition={{ duration: 0.4, ease: "easeOut" }}
                    className="space-y-6 text-center"
                  >
                    <div className="space-y-1">
                      <h1 className="text-[2.5rem] font-bold leading-[1.1] tracking-tight text-on-surface">Confirm Password</h1>
                      <p className="text-lg text-on-surface-variant font-light">Re-enter to confirm</p>
                    </div>
                    
                    <div className="space-y-4">
                      <form onSubmit={handleResetConfirmSubmit} className="space-y-4">
                        <div className="relative flex items-center">
                          <input 
                            type={showConfirmPassword ? "text" : "password"} 
                            placeholder="Re-enter Password"
                            value={confirmPassword}
                            onChange={(e) => {
                              setConfirmPassword(e.target.value);
                              setPasswordError("");
                            }}
                            className="w-full backdrop-blur-sm text-on-surface border border-outline-variant bg-surface-container/50 rounded-full py-3 pl-4 pr-[80px] focus:outline-none focus:border-primary/50 text-center tracking-widest placeholder:text-on-surface-variant/50 placeholder:tracking-normal"
                            required
                          />
                          <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                              className="text-on-surface-variant hover:text-on-surface transition-colors p-1"
                            >
                              {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                            <button 
                              type="submit"
                              className="text-on-primary-container w-9 h-9 flex items-center justify-center rounded-full bg-primary hover:bg-[#c9e6ff] transition-colors group overflow-hidden"
                            >
                              <span className="relative w-full h-full block overflow-hidden">
                                <span className="absolute inset-0 flex items-center justify-center transition-transform duration-300 group-hover:translate-x-full">
                                  →
                                </span>
                                <span className="absolute inset-0 flex items-center justify-center transition-transform duration-300 -translate-x-full group-hover:translate-x-0">
                                  →
                                </span>
                              </span>
                            </button>
                          </div>
                        </div>
                        {passwordError && (
                          <p className="text-error text-sm font-medium">{passwordError}</p>
                        )}
                      </form>
                    </div>
                    
                    <div className="flex justify-start px-2 pt-2">
                      <button 
                        type="button"
                        onClick={handleBackClick}
                        className="text-sm text-on-surface-variant hover:text-on-surface transition-colors"
                      >
                        ← Back
                      </button>
                    </div>
                  </motion.div>
                ) : step === "code" ? (
                  <motion.div 
                    key="code-step"
                    initial={{ opacity: 0, x: 100 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 100 }}
                    transition={{ duration: 0.4, ease: "easeOut" }}
                    className="space-y-6 text-center"
                  >
                    <div className="space-y-1">
                      <h1 className="text-[2.5rem] font-bold leading-[1.1] tracking-tight text-on-surface">We sent you a code</h1>
                      <p className="text-[1.25rem] text-on-surface-variant font-light">Please enter it</p>
                    </div>
                    
                    <div className="w-full">
                      <div className="relative rounded-full py-4 px-5 border border-outline-variant bg-surface-container/50 backdrop-blur-sm">
                        <div className="flex items-center justify-center">
                          {code.map((digit, i) => (
                            <div key={i} className="flex items-center">
                              <div className="relative">
                                <input
                                  ref={(el) => {
                                    codeInputRefs.current[i] = el;
                                  }}
                                  type="text"
                                  inputMode="numeric"
                                  pattern="[0-9]*"
                                  maxLength={1}
                                  value={digit}
                                  onChange={e => handleCodeChange(i, e.target.value)}
                                  onKeyDown={e => handleKeyDown(i, e)}
                                  className="w-8 text-center text-xl bg-transparent text-on-surface border-none focus:outline-none focus:ring-0 appearance-none"
                                  style={{ caretColor: 'transparent' }}
                                />
                                {!digit && (
                                  <div className="absolute top-0 left-0 w-full h-full flex items-center justify-center pointer-events-none">
                                    <span className="text-xl text-on-surface-variant/30">0</span>
                                  </div>
                                )}
                              </div>
                              {i < 5 && <span className="text-outline-variant text-xl">|</span>}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    
                    {(codeError || codeInfo) && (
                      <p className={codeError ? "text-error text-sm font-medium" : "text-sm text-on-surface-variant"}>{codeError || codeInfo}</p>
                    )}

                    <div>
                      <motion.p
                        onClick={handleResendCode}
                        className="text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer text-sm"
                        whileHover={{ scale: 1.02 }}
                        transition={{ duration: 0.2 }}
                      >
                        Resend code
                      </motion.p>
                    </div>
                    
                    <div className="flex w-full gap-3">
                      <motion.button 
                        onClick={handleBackClick}
                        className="rounded-full bg-surface-container border border-outline-variant text-on-surface font-medium px-8 py-3 hover:bg-surface-container-high transition-colors w-full"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        transition={{ duration: 0.2 }}
                      >
                        Back
                      </motion.button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div 
                    key="success-step"
                    initial={{ opacity: 0, y: 50 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, ease: "easeOut", delay: 0.3 }}
                    className="space-y-6 text-center"
                  >
                    <div className="space-y-1">
                      <h1 className="text-[2.5rem] font-bold leading-[1.1] tracking-tight text-on-surface">You're in!</h1>
                      <p className="text-[1.25rem] text-on-surface-variant font-light">Welcome to Project-M</p>
                    </div>
                    
                    <motion.div 
                      initial={{ scale: 0.8, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.5, delay: 0.5 }}
                      className="py-10"
                    >
                      <div className="mx-auto w-16 h-16 rounded-full bg-gradient-to-br from-primary to-[#c9e6ff] flex items-center justify-center shadow-[0_0_30px_rgba(137,206,255,0.4)]">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-[#003751]" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                      </div>
                    </motion.div>
                    
                    <motion.button 
                      onClick={() => navigate('/dashboard')}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: 1 }}
                      className="w-full rounded-full bg-primary text-on-primary-container font-medium py-3 hover:bg-[#c9e6ff] transition-colors shadow-lg shadow-primary/20"
                    >
                      Continue to Dashboard
                    </motion.button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
