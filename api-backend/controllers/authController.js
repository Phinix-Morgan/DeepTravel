const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const User = require("../models/User");
const EmailVerification = require("../models/EmailVerification");
const RefreshToken = require("../models/RefreshToken");
const PasswordResetToken = require("../models/PasswordResetToken");
const {
  getEmailConfig,
  sendPasswordResetEmail,
  sendVerificationEmail,
} = require("../services/emailService");

const {
  generateAccessToken,
  createRefreshToken,
  hashRefreshToken,
  setRefreshTokenCookie,
  clearRefreshTokenCookie,
} = require("../utils/authTokens");

// --------------------------------------------------
// Refresh-Token Reuse Detection Window
// --------------------------------------------------
// Consumed (soft-revoked) refresh tokens are kept
// this long so that a replayed token can be
// recognized and every session for the user
// revoked. Replays surface within minutes of a
// theft; 24 hours is comfortably inside that.
// --------------------------------------------------

const REFRESH_TOKEN_REUSE_DETECTION_WINDOW_MS =
  24 * 60 * 60 * 1000;

// --------------------------------------------------
// Login Enumeration Resistance
// --------------------------------------------------
// DUMMY_PASSWORD_HASH gives unknown-email and
// no-password login attempts the same full-cost
// bcrypt compare as real accounts, removing the
// timing oracle. INVALID_LOGIN_MESSAGE is the one
// uniform failure response; its Google hint is
// worded generically so it reveals nothing about
// the specific account.
// --------------------------------------------------

const DUMMY_PASSWORD_HASH = bcrypt.hashSync(
  crypto.randomBytes(24).toString("hex"),
  12
);

const INVALID_LOGIN_MESSAGE =
  "Invalid email or password. If you signed up with Google, use Continue with Google.";

// --------------------------------------------------
// Per-Account Email Cooldown
// --------------------------------------------------
// Resend-verification and forgot-password honor
// this minimum interval per account by silently
// skipping the mint-and-send when a fresh token
// already exists, so no account can be mail-bombed.
// --------------------------------------------------

const EMAIL_RESEND_COOLDOWN_MS = 60 * 1000;

async function register(req, res) {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "Name, email, and password are required.",
      });
    }

    getEmailConfig();

    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (normalizedName.length < 2) {
      return res.status(400).json({
        message: "Name must be at least 2 characters long.",
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        message: "Password must be at least 6 characters long.",
      });
    }

    const existingUser = await User.findOne({
      email: normalizedEmail,
    });

    if (existingUser) {
      return res.status(409).json({
        message: "An account with this email already exists.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await User.create({
      name: normalizedName,
      email: normalizedEmail,
      password: hashedPassword,
      authProvider: "local",
      emailVerified: false,
      role: "user",
    });

    const rawToken = crypto.randomBytes(32).toString("hex");

    const tokenHash = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");

    const expiresAt = new Date(
      Date.now() + 60 * 60 * 1000
    );

    await EmailVerification.create({
      user: user._id,
      tokenHash,
      expiresAt,
    });

    try {
      await sendVerificationEmail({
        recipient: user.email,
        name: user.name,
        token: rawToken,
      });
    } catch (error) {
      console.error(
        "Registration email delivery failed:",
        error.message
      );

      return res.status(503).json({
        message:
          "Account created, but the verification email could not be sent. Please try again later.",
      });
    }

    return res.status(201).json({
      message:
        "Account created successfully. Please verify your email.",

      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        authProvider: user.authProvider,
        emailVerified: user.emailVerified,
        role: user.role,
      },

    });
  } catch (error) {
    console.error("Registration error:", error);

    return res.status(error.statusCode || 500).json({
      message:
        error.statusCode
          ? error.message
          : "Something went wrong while creating the account.",
    });
  }
}

async function verifyEmail(req, res) {
  try {
    const { token } = req.params;

    if (!token) {
      return res.status(400).json({
        message: "Verification token is required.",
      });
    }

    const tokenHash = crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");

    const verification =
      await EmailVerification.findOne({
        tokenHash,
      });

    if (!verification) {
      return res.status(400).json({
        message: "Invalid or expired verification token.",
      });
    }

    if (verification.expiresAt < new Date()) {
      await EmailVerification.deleteOne({
        _id: verification._id,
      });

      return res.status(400).json({
        message: "Invalid or expired verification token.",
      });
    }

    const user = await User.findById(
      verification.user
    );

    if (!user) {
      await EmailVerification.deleteOne({
        _id: verification._id,
      });

      return res.status(404).json({
        message: "User account not found.",
      });
    }

    user.emailVerified = true;

    await user.save();

    await EmailVerification.deleteOne({
      _id: verification._id,
    });

    return res.status(200).json({
      message: "Email verified successfully.",
    });
  } catch (error) {
    console.error("Email verification error:", error);

    return res.status(500).json({
      message:
        "Something went wrong while verifying your email.",
    });
  }
}

async function resendVerificationEmail(req, res) {
  try {
    const { email } = req.body;

    const genericResponse = {
      message:
        "If an unverified account with that email exists, a new verification email has been sent.",
    };

    if (!email) {
      return res.status(400).json({
        message: "Email is required.",
      });
    }

    getEmailConfig();

    const normalizedEmail =
      email.trim().toLowerCase();

    const user = await User.findOne({
      email: normalizedEmail,
    });

    // Do not reveal whether the account exists.
    if (!user) {
      return res.status(200).json(
        genericResponse
      );
    }

    // Already verified accounts do not need another token.
    if (user.emailVerified) {
      return res.status(200).json(
        genericResponse
      );
    }

    // ------------------------------------------------
    // Per-account cooldown: when a fresh verification
    // token was just minted, silently skip this
    // request (same generic response, no email) so
    // repeating requests cannot mail-bomb the address.
    // ------------------------------------------------

    const newestVerification =
      await EmailVerification.findOne({
        user: user._id,
      }).sort({ createdAt: -1 });

    if (
      newestVerification &&
      Date.now() -
        newestVerification.createdAt.getTime() <
        EMAIL_RESEND_COOLDOWN_MS
    ) {
      return res.status(200).json(
        genericResponse
      );
    }

    // Remove previous verification tokens.
    await EmailVerification.deleteMany({
      user: user._id,
    });

    const rawToken = crypto
      .randomBytes(32)
      .toString("hex");

    const tokenHash = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");

    const expiresAt = new Date(
      Date.now() + 60 * 60 * 1000
    );

    await EmailVerification.create({
      user: user._id,
      tokenHash,
      expiresAt,
    });

    try {
      await sendVerificationEmail({
        recipient: user.email,
        name: user.name,
        token: rawToken,
      });
    } catch (error) {
      console.error(
        "Verification email delivery failed:",
        error.message
      );
    }

    return res.status(200).json({
      ...genericResponse,
    });
  } catch (error) {
    console.error(
      "Resend verification error:",
      error
    );

    return res.status(error.statusCode || 500).json({
      message:
        error.statusCode
          ? error.message
          : "Something went wrong while processing the verification request.",
    });
  }
}

async function login(req, res) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const user = await User.findOne({
      email: normalizedEmail,
    });

    // ------------------------------------------------
    // Enumeration resistance: every failure path runs
    // exactly one full-cost bcrypt compare (against a
    // dummy hash when no real hash exists) and returns
    // the same uniform response. Account-specific
    // branches are only reachable after the password
    // has been proven, so an attacker without the
    // password can learn nothing about which emails
    // exist, which use Google, or which are unverified.
    // ------------------------------------------------

    const passwordMatches = await bcrypt.compare(
      password,
      user?.password || DUMMY_PASSWORD_HASH
    );

    if (!user || !passwordMatches) {
      return res.status(401).json({
        message: INVALID_LOGIN_MESSAGE,
      });
    }

    if (user.authProvider !== "local") {
      return res.status(400).json({
        message:
          "This account uses Google sign-in. Please continue with Google.",
      });
    }

    if (!user.emailVerified) {
      return res.status(403).json({
        message:
          "Please verify your email before logging in.",
      });
    }

    const accessToken = generateAccessToken(user);

    const refreshToken =
      await createRefreshToken(user);

    setRefreshTokenCookie(res, refreshToken);

    return res.status(200).json({
      message: "Login successful.",

      token: accessToken,

      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        authProvider: user.authProvider,
        emailVerified: user.emailVerified,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      message:
        "Something went wrong while logging in.",
    });
  }
}

async function getMe(req, res) {
  try {
    const user = await User.findById(
      req.user.userId
    ).select("-password");

    if (!user) {
      return res.status(404).json({
        message: "User account not found.",
      });
    }

    return res.status(200).json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        authProvider: user.authProvider,
        emailVerified: user.emailVerified,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Get current user error:", error);

    return res.status(500).json({
      message:
        "Something went wrong while retrieving your account.",
    });
  }
}

async function googleLogin(req, res) {
  try {
    const { OAuth2Client } = require(
      "google-auth-library"
    );

    const googleClient = new OAuth2Client(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      process.env.GOOGLE_CALLBACK_URL
    );

    // ------------------------------------------------
    // CSRF protection for the OAuth redirect flow:
    // a random state travels to Google and must come
    // back unchanged on the callback, matching the
    // HttpOnly cookie set here. The callback is a
    // top-level GET navigation, so a "lax" cookie is
    // delivered in both development and production.
    // ------------------------------------------------

    const oauthState = crypto
      .randomBytes(32)
      .toString("hex");

    const authUrl =
      googleClient.generateAuthUrl({
        access_type: "offline",

        scope: [
          "openid",
          "email",
          "profile",
        ],

        state: oauthState,

        prompt: "select_account",
      });

    res.cookie("oauthState", oauthState, {
      httpOnly: true,
      secure:
        process.env.NODE_ENV ===
        "production",
      sameSite: "lax",
      maxAge: 10 * 60 * 1000,
      path: "/api/auth",
    });

    return res.redirect(authUrl);
  } catch (error) {
    console.error(
      "Google OAuth start error:",
      error
    );

    return res.status(500).json({
      message:
        "Something went wrong while starting Google sign-in.",
    });
  }
}

async function googleCallback(req, res) {
  try {
    const { OAuth2Client } = require(
      "google-auth-library"
    );

    const googleClient = new OAuth2Client(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      process.env.GOOGLE_CALLBACK_URL
    );

    const { code, state } = req.query;

    const frontendUrl =
      process.env.FRONTEND_URL ||
      "http://localhost:5173";

    // ------------------------------------------------
    // The state cookie is consumed exactly once on
    // every callback visit, success or failure, so a
    // captured state value can never be replayed.
    // ------------------------------------------------

    const clearOAuthStateCookie = () =>
      res.clearCookie("oauthState", {
        httpOnly: true,
        secure:
          process.env.NODE_ENV ===
          "production",
        sameSite: "lax",
        path: "/api/auth",
      });

    // ------------------------------------------------
    // CSRF protection: the state query parameter must
    // match the HttpOnly cookie set by googleLogin.
    // A missing, stale or mismatched state means the
    // redirect did not originate from this
    // application; refuse the sign-in and send the
    // browser to the frontend failure panel.
    // ------------------------------------------------

    const expectedState =
      req.cookies.oauthState;

    const statesMatch =
      typeof state === "string" &&
      typeof expectedState === "string" &&
      state.length ===
        expectedState.length &&
      crypto.timingSafeEqual(
        Buffer.from(state, "utf8"),
        Buffer.from(expectedState, "utf8")
      );

    clearOAuthStateCookie();

    if (!statesMatch) {
      return res.redirect(
        `${frontendUrl}/oauth/callback?error=google_signin_failed`
      );
    }

    if (!code) {
      return res.status(400).json({
        message:
          "Google authorization code is missing.",
      });
    }

    const { tokens } =
      await googleClient.getToken(code);

    if (!tokens.id_token) {
      return res.status(401).json({
        message:
          "Google did not return a valid identity token.",
      });
    }

    googleClient.setCredentials(tokens);

    const ticket =
      await googleClient.verifyIdToken({
        idToken: tokens.id_token,
        audience: process.env.GOOGLE_CLIENT_ID,
      });

    const payload = ticket.getPayload();

    if (!payload) {
      return res.status(401).json({
        message:
          "Unable to verify Google account.",
      });
    }

    const {
      sub: googleId,
      email,
      name,
      email_verified: emailVerified,
    } = payload;

    if (!googleId || !email) {
      return res.status(400).json({
        message:
          "Google account did not provide the required information.",
      });
    }

    if (!emailVerified) {
      return res.status(403).json({
        message:
          "Your Google email address has not been verified.",
      });
    }

    const normalizedEmail =
      email.trim().toLowerCase();

    let user = await User.findOne({
      $or: [
        { googleId },
        { email: normalizedEmail },
      ],
    });

    if (!user) {
      user = await User.create({
        name: name || "Google User",
        email: normalizedEmail,
        password: null,
        googleId,
        authProvider: "google",
        emailVerified: true,
        role: "user",
      });
    } else {
      if (
        user.authProvider === "local" &&
        !user.googleId
      ) {
        return res.status(409).json({
          message:
            "An account with this email already exists. Please sign in using your email and password.",
        });
      }

      if (
        user.googleId &&
        user.googleId !== googleId
      ) {
        return res.status(409).json({
          message:
            "This email is already associated with another Google account.",
        });
      }

      user.googleId = googleId;
      user.authProvider = "google";
      user.emailVerified = true;

      if (name && !user.name) {
        user.name = name;
      }

      await user.save();
    }

    const accessToken =
      generateAccessToken(user);

    const refreshToken =
      await createRefreshToken(user);

    setRefreshTokenCookie(
      res,
      refreshToken
    );

    /*
     * Google OAuth has completed successfully.
     *
     * The refresh token is already stored in the
     * HttpOnly cookie above. Do not put the access
     * token in the redirect URL. The React callback
     * page will call /api/auth/refresh using the
     * refresh cookie and establish the frontend session.
     */
    return res.redirect(
      `${frontendUrl}/oauth/callback`
    );
  } catch (error) {
    console.error(
      "Google OAuth callback error:",
      error
    );

    return res.status(500).json({
      message:
        "Something went wrong while signing in with Google.",
    });
  }
}

async function refreshAccessToken(req, res) {
  try {
    const rawRefreshToken =
      req.cookies.refreshToken;

    if (!rawRefreshToken) {
      return res.status(401).json({
        message: "Refresh token required.",
      });
    }

    const tokenHash =
      hashRefreshToken(rawRefreshToken);

    const storedToken =
      await RefreshToken.findOne({
        tokenHash,
      });

    if (!storedToken) {
      return res.status(401).json({
        message: "Invalid refresh token.",
      });
    }

    // ------------------------------------------------
    // Reuse detection: a token that has already been
    // consumed by a rotation or a logout must never
    // be presented again. Replaying one means the
    // cookie was stolen, so every session for this
    // user is revoked and re-login is forced.
    // ------------------------------------------------

    if (storedToken.revokedAt) {
      await RefreshToken.deleteMany({
        user: storedToken.user,
      });

      clearRefreshTokenCookie(res);

      return res.status(401).json({
        message:
          "Session expired due to suspicious activity. Please sign in again.",
      });
    }

    if (storedToken.expiresAt < new Date()) {
      await RefreshToken.deleteOne({
        _id: storedToken._id,
      });

      return res.status(401).json({
        message: "Refresh token has expired.",
      });
    }

    const user = await User.findById(
      storedToken.user
    );

    if (!user) {
      await RefreshToken.deleteOne({
        _id: storedToken._id,
      });

      return res.status(404).json({
        message: "User account not found.",
      });
    }

    // ------------------------------------------------
    // Rotate by soft-revoking (not deleting) so the
    // consumed token keeps testifying against replays
    // for the detection window below. The revokedAt
    // null precondition makes concurrent refreshes
    // with the same token single-winner: the loser is
    // treated exactly like a replayed token.
    // ------------------------------------------------

    const revocation =
      await RefreshToken.updateOne(
        {
          _id: storedToken._id,
          revokedAt: null,
        },
        {
          $set: {
            revokedAt: new Date(),
          },
        }
      );

    if (revocation.matchedCount === 0) {
      await RefreshToken.deleteMany({
        user: storedToken.user,
      });

      clearRefreshTokenCookie(res);

      return res.status(401).json({
        message:
          "Session expired due to suspicious activity. Please sign in again.",
      });
    }

    // ------------------------------------------------
    // Opportunistic prune: consumed tokens testify
    // for 24 hours and are then removed, keeping the
    // collection bounded. Replay attacks surface
    // within minutes of the theft, well inside this
    // window.
    // ------------------------------------------------

    await RefreshToken.deleteMany({
      user: user._id,
      revokedAt: {
        $lt: new Date(
          Date.now() -
            REFRESH_TOKEN_REUSE_DETECTION_WINDOW_MS
        ),
      },
    });

    const newAccessToken =
      generateAccessToken(user);

    const newRefreshToken =
      await createRefreshToken(user);

    setRefreshTokenCookie(
      res,
      newRefreshToken
    );

    return res.status(200).json({
      message:
        "Access token refreshed successfully.",
      token: newAccessToken,
    });
  } catch (error) {
    console.error(
      "Refresh token error:",
      error
    );

    return res.status(500).json({
      message:
        "Something went wrong while refreshing the access token.",
    });
  }
}

async function logout(req, res) {
  try {
    const rawRefreshToken =
      req.cookies.refreshToken;

    if (rawRefreshToken) {
      const tokenHash =
        hashRefreshToken(rawRefreshToken);

      // Soft-revoke instead of deleting so the
      // consumed token keeps testifying against
      // replays: presenting a logged-out token again
      // triggers reuse detection and revokes every
      // session for the user.

      await RefreshToken.updateOne(
        {
          tokenHash,
          revokedAt: null,
        },
        {
          $set: {
            revokedAt: new Date(),
          },
        }
      );
    }

    clearRefreshTokenCookie(res);

    return res.status(200).json({
      message: "Logout successful.",
    });
  } catch (error) {
    console.error("Logout error:", error);

    clearRefreshTokenCookie(res);

    return res.status(500).json({
      message:
        "Something went wrong while logging out.",
    });
  }
}

async function forgotPassword(req, res) {
  try {
    const { email } = req.body;

    const genericResponse = {
      message:
        "If an account with that email exists, a password reset email has been sent.",
    };

    if (!email) {
      return res.status(400).json({
        message: "Email is required.",
      });
    }

    getEmailConfig();

    const normalizedEmail =
      email.trim().toLowerCase();

    const user = await User.findOne({
      email: normalizedEmail,
    });

    if (!user) {
      return res.status(200).json(
        genericResponse
      );
    }

    if (
      user.authProvider !== "local" ||
      !user.password
    ) {
      return res.status(200).json(
        genericResponse
      );
    }

    // ------------------------------------------------
    // Per-account cooldown: when a fresh reset token
    // was just minted, silently skip this request
    // (same generic response, no email) so repeating
    // requests cannot mail-bomb the address. The
    // uniform response keeps account existence hidden.
    // ------------------------------------------------

    const newestResetToken =
      await PasswordResetToken.findOne({
        user: user._id,
      }).sort({ createdAt: -1 });

    if (
      newestResetToken &&
      Date.now() -
        newestResetToken.createdAt.getTime() <
        EMAIL_RESEND_COOLDOWN_MS
    ) {
      return res.status(200).json(
        genericResponse
      );
    }

    await PasswordResetToken.deleteMany({
      user: user._id,
    });

    const rawToken = crypto
      .randomBytes(32)
      .toString("hex");

    const tokenHash = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");

    const expiresAt = new Date(
      Date.now() + 15 * 60 * 1000
    );

    await PasswordResetToken.create({
      user: user._id,
      tokenHash,
      expiresAt,
    });

    try {
      await sendPasswordResetEmail({
        recipient: user.email,
        name: user.name,
        token: rawToken,
      });
    } catch (error) {
      console.error(
        "Password reset email delivery failed:",
        error.message
      );
    }

    return res.status(200).json({
      ...genericResponse,
    });
  } catch (error) {
    console.error(
      "Forgot password error:",
      error
    );

    return res.status(error.statusCode || 500).json({
      message:
        error.statusCode
          ? error.message
          : "Something went wrong while processing the password reset request.",
    });
  }
}

async function resetPassword(req, res) {
  try {
    const { token } = req.params;
    const { password } = req.body;

    if (!token) {
      return res.status(400).json({
        message:
          "Password reset token is required.",
      });
    }

    if (!password) {
      return res.status(400).json({
        message: "New password is required.",
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        message:
          "Password must be at least 6 characters long.",
      });
    }

    const tokenHash = crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");

    const resetToken =
      await PasswordResetToken.findOne({
        tokenHash,
      });

    if (!resetToken) {
      return res.status(400).json({
        message:
          "Invalid or expired password reset token.",
      });
    }

    if (resetToken.expiresAt < new Date()) {
      await PasswordResetToken.deleteOne({
        _id: resetToken._id,
      });

      return res.status(400).json({
        message:
          "Invalid or expired password reset token.",
      });
    }

    const user = await User.findById(
      resetToken.user
    );

    if (!user) {
      await PasswordResetToken.deleteOne({
        _id: resetToken._id,
      });

      return res.status(404).json({
        message: "User account not found.",
      });
    }

    const hashedPassword =
      await bcrypt.hash(password, 12);

    user.password = hashedPassword;
    user.authProvider = "local";
    user.emailVerified = true;

    await user.save();

    await PasswordResetToken.deleteOne({
      _id: resetToken._id,
    });

    await RefreshToken.deleteMany({
      user: user._id,
    });

    return res.status(200).json({
      message:
        "Password reset successfully. Please log in again.",
    });
  } catch (error) {
    console.error(
      "Reset password error:",
      error
    );

    return res.status(500).json({
      message:
        "Something went wrong while resetting your password.",
    });
  }
}


async function changePassword(req, res) {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        message:
          "Current password and new password are required.",
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        message:
          "New password must be at least 6 characters long.",
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        message:
          "New password must be different from your current password.",
      });
    }

    const user = await User.findById(req.user.userId);

    if (!user) {
      return res.status(404).json({
        message: "User account not found.",
      });
    }

    if (user.authProvider !== "local" || !user.password) {
      return res.status(400).json({
        message:
          "Password changes are not available for this account. Please use your authentication provider.",
      });
    }

    const passwordMatches = await bcrypt.compare(
      currentPassword,
      user.password
    );

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Current password is incorrect.",
      });
    }

    const hashedPassword = await bcrypt.hash(
      newPassword,
      12
    );

    user.password = hashedPassword;

    await user.save();

    // Revoke every existing refresh session.
    await RefreshToken.deleteMany({
      user: user._id,
    });

    // Also clear the current refresh cookie.
    clearRefreshTokenCookie(res);

    return res.status(200).json({
      message:
        "Password changed successfully. Please log in again.",
    });
  } catch (error) {
    console.error(
      "Change password error:",
      error
    );

    return res.status(500).json({
      message:
        "Something went wrong while changing your password.",
    });
  }
}

async function logoutAllSessions(req, res) {
  try {
    const userId = req.user.userId;

    await RefreshToken.deleteMany({
      user: userId,
    });

    clearRefreshTokenCookie(res);

    return res.status(200).json({
      message: "All sessions have been logged out successfully.",
    });
  } catch (error) {
    console.error(
      "Logout all sessions error:",
      error
    );

    return res.status(500).json({
      message:
        "Something went wrong while logging out of all sessions.",
    });
  }
}


module.exports = {
  register,
  verifyEmail,
  resendVerificationEmail,
  login,
  getMe,
  googleLogin,
  googleCallback,
  refreshAccessToken,
  logout,
  logoutAllSessions,
  forgotPassword,
  resetPassword,
  changePassword,
};
