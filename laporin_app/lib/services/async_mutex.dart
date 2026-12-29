import 'dart:async';

/// Menjalankan operasi satu per satu sesuai urutan pemanggilan.
class AsyncMutex {
  Future<void> _tail = Future.value();

  Future<T> run<T>(Future<T> Function() action) {
    final completer = Completer<void>();
    final previous = _tail;
    _tail = completer.future;
    return previous.then((_) => action()).whenComplete(() {
      completer.complete();
    });
  }
}
