class Report {
  final int id;
  final int userId;
  final String title;
  final String description;
  final String location;
  final String category;
  final String urgency;
  final String status;
  final String? aiSummary;
  final String? blockchainTxHash;
  final String? imageUrl;
  final double? latitude;
  final double? longitude;
  final DateTime createdAt;
  final DateTime updatedAt;
  final String? userName;
  final String? userEmail;
  final String? rtRw;
  final bool isSensitive; // Laporan sensitif/rahasia
  final bool escalated;
  final String? escalatedAt;
  final bool hasCompletionPhoto;
  final List<ReportHistory>? history;

  Report({
    required this.id,
    required this.userId,
    required this.title,
    required this.description,
    required this.location,
    required this.category,
    required this.urgency,
    required this.status,
    this.aiSummary,
    this.blockchainTxHash,
    this.imageUrl,
    this.latitude,
    this.longitude,
    required this.createdAt,
    required this.updatedAt,
    this.userName,
    this.userEmail,
    this.rtRw,
    this.isSensitive = false,
    this.escalated = false,
    this.escalatedAt,
    this.hasCompletionPhoto = false,
    this.history,
  });

  factory Report.fromJson(Map<String, dynamic> json) {
    final historyData = json['history'] as List?;
    final history = historyData != null
        ? historyData.map((e) => ReportHistory.fromJson(e as Map<String, dynamic>)).toList()
        : null;

    return Report(
      id: json['id'] ?? 0,
      userId: json['user_id'] ?? json['userId'] ?? 0,
      title: json['title'] ?? '',
      description: json['description'] ?? '',
      location: json['location'] ?? '',
      category: json['category'] ?? '',
      urgency: json['urgency'] ?? '',
      status: json['status'] ?? 'pending',
      aiSummary: json['ai_summary'] ?? json['aiSummary'],
      blockchainTxHash: json['blockchain_tx_hash'] ?? json['blockchainTxHash'],
      imageUrl: json['image_url'] ?? json['imageUrl'],
      latitude: json['latitude']?.toDouble(),
      longitude: json['longitude']?.toDouble(),
      createdAt: json['created_at'] != null
          ? DateTime.parse(json['created_at'])
          : DateTime.now(),
      updatedAt: json['updated_at'] != null
          ? DateTime.parse(json['updated_at'])
          : DateTime.now(),
      userName: json['user_name'] ?? json['userName'],
      userEmail: json['user_email'] ?? json['userEmail'],
      rtRw: json['rt_rw'] ?? json['rtRw'],
      isSensitive: json['is_sensitive'] ?? json['isSensitive'] ?? false,
      escalated: json['escalated'] ?? false,
      escalatedAt: json['escalated_at'] ?? json['escalatedAt'],
      hasCompletionPhoto: json['has_completion_photo'] ?? json['hasCompletionPhoto'] ?? false,
      history: history,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'title': title,
      'description': description,
      'location': location,
      'category': category,
      'urgency': urgency,
      'imageUrl': imageUrl,
      'latitude': latitude,
      'longitude': longitude,
    };
  }
}

class ReportHistory {
  final String status;
  final String? action;
  final String? notes;
  final DateTime createdAt;

  ReportHistory({
    required this.status,
    this.action,
    this.notes,
    required this.createdAt,
  });

  factory ReportHistory.fromJson(Map<String, dynamic> json) {
    return ReportHistory(
      status: json['status'] ?? '',
      action: json['action'],
      notes: json['notes'],
      createdAt: json['created_at'] != null
          ? DateTime.parse(json['created_at'])
          : DateTime.now(),
    );
  }
}

