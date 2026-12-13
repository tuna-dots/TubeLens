package kr.tubelens.player;

// A transport timeout is also an InterruptedIOException, but must complete the
// callback so the service releases its pending text and concurrency slot.
final class TranslationCancelled extends java.io.InterruptedIOException {}
