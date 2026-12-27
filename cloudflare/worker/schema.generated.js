// Gerado por cloudflare/tools/generate-d1.mjs — não editar à mão.
export const ENUMS = {"app_role":["admin","user"],"demand_status":["CONCLUIDO","EM_EXECUCAO","NAO_FEITO","CANCELADO"]};
export const TABLES = {
 "activity_logs": {
  "columns": {
   "id": "uuid",
   "user_name": "text",
   "action_type": "text",
   "entity_type": "text",
   "entity_id": "text",
   "entity_name": "text",
   "client_name": "text",
   "description": "text",
   "created_at": "ts",
   "old_value": "text",
   "new_value": "text"
  },
  "pk": [
   "id"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "user_name",
   "action_type",
   "entity_type",
   "description",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": null,
    "check": null
   },
   "DELETE": {
    "using": null,
    "check": null
   }
  }
 },
 "app_users": {
  "columns": {
   "id": "uuid",
   "name": "text",
   "display_name": "text",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "name",
   "display_name",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": null,
    "check": null
   },
   "DELETE": {
    "using": null,
    "check": null
   }
  }
 },
 "audit_client_items": {
  "columns": {
   "id": "uuid",
   "audit_id": "uuid",
   "client_id": "uuid",
   "status": "text",
   "assignee_id": "uuid",
   "notes": "text",
   "started_at": "ts",
   "completed_at": "ts",
   "validated_at": "ts",
   "validated_by": "text",
   "created_at": "ts",
   "updated_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "audit_client_items_assignee_id_fkey",
    "columns": [
     "assignee_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "audit_client_items_audit_id_fkey",
    "columns": [
     "audit_id"
    ],
    "refTable": "audits",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "audit_client_items_client_id_fkey",
    "columns": [
     "client_id"
    ],
    "refTable": "clients",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "audit_id",
    "client_id"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "status": "pending"
  },
  "notNull": [
   "id",
   "audit_id",
   "client_id",
   "status",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  },
  "touch": true
 },
 "audit_client_results": {
  "columns": {
   "id": "uuid",
   "audit_client_item_id": "uuid",
   "audit_criterion_id": "uuid",
   "result": "text",
   "notes": "text",
   "evidence_url": "text",
   "evaluated_at": "ts",
   "evaluated_by": "text",
   "created_at": "ts",
   "updated_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "audit_client_results_audit_client_item_id_fkey",
    "columns": [
     "audit_client_item_id"
    ],
    "refTable": "audit_client_items",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "audit_client_results_audit_criterion_id_fkey",
    "columns": [
     "audit_criterion_id"
    ],
    "refTable": "audit_criteria",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "audit_client_item_id",
    "audit_criterion_id"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "result": "pending"
  },
  "notNull": [
   "id",
   "audit_client_item_id",
   "audit_criterion_id",
   "result",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  },
  "touch": true
 },
 "audit_criteria": {
  "columns": {
   "id": "uuid",
   "audit_id": "uuid",
   "title": "text",
   "description": "text",
   "display_order": "int",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "audit_criteria_audit_id_fkey",
    "columns": [
     "audit_id"
    ],
    "refTable": "audits",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {
   "display_order": 0
  },
  "notNull": [
   "id",
   "audit_id",
   "title",
   "display_order",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "audit_events": {
  "columns": {
   "id": "uuid",
   "audit_id": "uuid",
   "audit_client_item_id": "uuid",
   "actor_user_id": "text",
   "action_type": "text",
   "before_data": "json",
   "after_data": "json",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "audit_events_audit_client_item_id_fkey",
    "columns": [
     "audit_client_item_id"
    ],
    "refTable": "audit_client_items",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "audit_events_audit_id_fkey",
    "columns": [
     "audit_id"
    ],
    "refTable": "audits",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {
   "actor_user_id": "Sistema"
  },
  "notNull": [
   "id",
   "audit_id",
   "actor_user_id",
   "action_type",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "audits": {
  "columns": {
   "id": "uuid",
   "title": "text",
   "description": "text",
   "objective": "text",
   "status": "text",
   "starts_at": "ts",
   "due_at": "ts",
   "closed_at": "ts",
   "created_by": "text",
   "validated_by": "text",
   "created_at": "ts",
   "updated_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "starts_at": "now",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "status": "active",
   "created_by": "Sistema"
  },
  "notNull": [
   "id",
   "title",
   "status",
   "starts_at",
   "created_by",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  },
  "touch": true
 },
 "challenge_completion_conditions": {
  "columns": {
   "id": "uuid",
   "challenge_id": "uuid",
   "title": "text",
   "sort_order": "int",
   "is_required": "bool",
   "completed_at": "ts",
   "completed_by": "text",
   "created_at": "ts",
   "updated_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "challenge_completion_conditions_challenge_id_fkey",
    "columns": [
     "challenge_id"
    ],
    "refTable": "challenges",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "sort_order": 0,
   "is_required": true
  },
  "notNull": [
   "id",
   "challenge_id",
   "title",
   "sort_order",
   "is_required",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "challenge_events": {
  "columns": {
   "id": "uuid",
   "challenge_id": "uuid",
   "actor_user_id": "text",
   "action_type": "text",
   "before_data": "json",
   "after_data": "json",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "challenge_events_challenge_id_fkey",
    "columns": [
     "challenge_id"
    ],
    "refTable": "challenges",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {
   "actor_user_id": "Sistema"
  },
  "notNull": [
   "id",
   "challenge_id",
   "actor_user_id",
   "action_type",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "challenge_evidences": {
  "columns": {
   "id": "uuid",
   "challenge_id": "uuid",
   "description": "text",
   "url": "text",
   "created_by": "text",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "challenge_evidences_challenge_id_fkey",
    "columns": [
     "challenge_id"
    ],
    "refTable": "challenges",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {
   "created_by": "Sistema"
  },
  "notNull": [
   "id",
   "challenge_id",
   "description",
   "created_by",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "challenge_items": {
  "columns": {
   "id": "uuid",
   "challenge_id": "uuid",
   "item_type": "text",
   "item_id": "uuid",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "challenge_items_challenge_id_fkey",
    "columns": [
     "challenge_id"
    ],
    "refTable": "challenges",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "challenge_id",
    "item_type",
    "item_id"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "challenge_id",
   "item_type",
   "item_id",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "challenge_participants": {
  "columns": {
   "id": "uuid",
   "challenge_id": "uuid",
   "collaborator_id": "uuid",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "challenge_participants_challenge_id_fkey",
    "columns": [
     "challenge_id"
    ],
    "refTable": "challenges",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "challenge_participants_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "challenge_id",
    "collaborator_id"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "challenge_id",
   "collaborator_id",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "challenge_value_requests": {
  "columns": {
   "id": "uuid",
   "challenge_id": "uuid",
   "collaborator_id": "uuid",
   "justification": "text",
   "status": "text",
   "admin_note": "text",
   "requested_at": "ts",
   "reviewed_at": "ts",
   "reviewed_by": "text"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "challenge_value_requests_challenge_id_fkey",
    "columns": [
     "challenge_id"
    ],
    "refTable": "challenges",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "challenge_value_requests_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "requested_at": "now"
  },
  "literals": {
   "status": "pending"
  },
  "notNull": [
   "id",
   "challenge_id",
   "collaborator_id",
   "justification",
   "status",
   "requested_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "challenges": {
  "columns": {
   "id": "uuid",
   "title": "text",
   "description": "text",
   "success_criteria": "text",
   "client_id": "uuid",
   "status": "text",
   "due_at": "ts",
   "reward_superstars": "int",
   "penalty_stars": "int",
   "created_by": "text",
   "resolved_by": "text",
   "resolved_at": "ts",
   "resolution_notes": "text",
   "created_at": "ts",
   "updated_at": "ts",
   "challenge_kind": "text",
   "expected_deliverable": "text",
   "evidence_requirements": "text",
   "import_key": "text",
   "reward_stars": "int",
   "reward_status": "text",
   "reward_configured_at": "ts",
   "reward_configured_by": "text",
   "completion_mode": "text"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "challenges_client_id_fkey",
    "columns": [
     "client_id"
    ],
    "refTable": "clients",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "status": "draft",
   "reward_superstars": 0,
   "penalty_stars": 0,
   "created_by": "Sistema",
   "challenge_kind": "company_general",
   "reward_stars": 0,
   "reward_status": "unpriced",
   "completion_mode": "guidance"
  },
  "notNull": [
   "id",
   "title",
   "success_criteria",
   "status",
   "reward_superstars",
   "penalty_stars",
   "created_by",
   "created_at",
   "updated_at",
   "challenge_kind",
   "reward_stars",
   "reward_status",
   "completion_mode"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  },
  "touch": true
 },
 "client_collaborator_assignments": {
  "columns": {
   "id": "uuid",
   "client_id": "uuid",
   "collaborator_id": "uuid",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "client_collaborator_assignments_client_id_fkey",
    "columns": [
     "client_id"
    ],
    "refTable": "clients",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "client_collaborator_assignments_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "client_id",
    "collaborator_id"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "client_id",
   "collaborator_id",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  }
 },
 "client_comments": {
  "columns": {
   "id": "uuid",
   "client_id": "uuid",
   "author_user_id": "uuid",
   "author_name": "text",
   "comment_text": "text",
   "created_at": "ts",
   "is_pinned": "bool",
   "read_celine": "bool",
   "read_gabi": "bool",
   "read_darley": "bool",
   "read_vanessa": "bool",
   "read_patrick": "bool",
   "comment_type": "text",
   "required_readers": "json",
   "read_timestamps": "json",
   "is_closed": "bool",
   "closed_by": "text",
   "closed_at": "ts",
   "is_edited": "bool",
   "is_archived": "bool",
   "archived_by": "text",
   "archived_at": "ts",
   "reply_to_id": "uuid",
   "task_id": "uuid"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "client_comments_author_user_id_fkey",
    "columns": [
     "author_user_id"
    ],
    "refTable": "auth_users",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "client_comments_client_id_fkey",
    "columns": [
     "client_id"
    ],
    "refTable": "clients",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "client_comments_reply_to_id_fkey",
    "columns": [
     "reply_to_id"
    ],
    "refTable": "client_comments",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "client_comments_task_id_fkey",
    "columns": [
     "task_id"
    ],
    "refTable": "tasks",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {
   "author_name": "Patrick",
   "is_pinned": false,
   "read_celine": false,
   "read_gabi": false,
   "read_darley": false,
   "read_vanessa": false,
   "read_patrick": false,
   "comment_type": "informativo",
   "required_readers": "[]",
   "read_timestamps": "{}",
   "is_closed": false,
   "is_edited": false,
   "is_archived": false
  },
  "notNull": [
   "id",
   "client_id",
   "author_name",
   "comment_text",
   "created_at",
   "is_pinned",
   "read_celine",
   "read_gabi",
   "read_darley",
   "read_vanessa",
   "read_patrick",
   "comment_type",
   "required_readers",
   "read_timestamps",
   "is_closed",
   "is_edited",
   "is_archived"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  }
 },
 "clients": {
  "columns": {
   "id": "uuid",
   "name": "text",
   "initials": "text",
   "logo_url": "text",
   "is_priority": "bool",
   "is_active": "bool",
   "display_order": "int",
   "processes": "int",
   "licenses": "int",
   "demands_completed": "int",
   "demands_in_progress": "int",
   "demands_not_started": "int",
   "demands_cancelled": "int",
   "collaborator_celine": "bool",
   "collaborator_gabi": "bool",
   "collaborator_darley": "bool",
   "collaborator_vanessa": "bool",
   "created_at": "ts",
   "updated_at": "ts",
   "demands_celine": "int",
   "demands_gabi": "int",
   "demands_darley": "int",
   "demands_vanessa": "int",
   "lic_validas_count": "int",
   "lic_proximo_venc_count": "int",
   "lic_fora_validade_count": "int",
   "lic_proxima_data_vencimento": "date",
   "proc_total_count": "int",
   "proc_deferido_count": "int",
   "proc_em_analise_orgao_count": "int",
   "proc_em_analise_ramos_count": "int",
   "proc_notificado_count": "int",
   "proc_reprovado_count": "int",
   "is_checked": "bool",
   "client_type": "text",
   "is_highlighted": "bool",
   "comment_count": "int",
   "notif_total_count": "int",
   "notif_pendente_count": "int",
   "notif_atendida_count": "int",
   "municipios": "json",
   "cond_atendidas_count": "int",
   "cond_a_vencer_count": "int",
   "cond_vencidas_count": "int",
   "notif_item_atendido_count": "int",
   "notif_item_pendente_count": "int",
   "notif_item_vencido_count": "int",
   "pending_ciencia_count": "int",
   "universe_category": "text",
   "universe_collaborator_id": "uuid"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "clients_universe_collaborator_id_fkey",
    "columns": [
     "universe_collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "is_priority": false,
   "is_active": true,
   "display_order": 1,
   "processes": 0,
   "licenses": 0,
   "demands_completed": 0,
   "demands_in_progress": 0,
   "demands_not_started": 0,
   "demands_cancelled": 0,
   "collaborator_celine": false,
   "collaborator_gabi": false,
   "collaborator_darley": false,
   "collaborator_vanessa": false,
   "demands_celine": 0,
   "demands_gabi": 0,
   "demands_darley": 0,
   "demands_vanessa": 0,
   "lic_validas_count": 0,
   "lic_proximo_venc_count": 0,
   "lic_fora_validade_count": 0,
   "proc_total_count": 0,
   "proc_deferido_count": 0,
   "proc_em_analise_orgao_count": 0,
   "proc_em_analise_ramos_count": 0,
   "proc_notificado_count": 0,
   "proc_reprovado_count": 0,
   "is_checked": false,
   "client_type": "AC",
   "is_highlighted": false,
   "comment_count": 0,
   "notif_total_count": 0,
   "notif_pendente_count": 0,
   "notif_atendida_count": 0,
   "municipios": "[]",
   "cond_atendidas_count": 0,
   "cond_a_vencer_count": 0,
   "cond_vencidas_count": 0,
   "notif_item_atendido_count": 0,
   "notif_item_pendente_count": 0,
   "notif_item_vencido_count": 0,
   "pending_ciencia_count": 0
  },
  "notNull": [
   "id",
   "name",
   "initials",
   "is_priority",
   "is_active",
   "display_order",
   "processes",
   "licenses",
   "demands_completed",
   "demands_in_progress",
   "demands_not_started",
   "demands_cancelled",
   "collaborator_celine",
   "collaborator_gabi",
   "collaborator_darley",
   "collaborator_vanessa",
   "created_at",
   "updated_at",
   "demands_celine",
   "demands_gabi",
   "demands_darley",
   "demands_vanessa",
   "lic_validas_count",
   "lic_proximo_venc_count",
   "lic_fora_validade_count",
   "proc_total_count",
   "proc_deferido_count",
   "proc_em_analise_orgao_count",
   "proc_em_analise_ramos_count",
   "proc_notificado_count",
   "proc_reprovado_count",
   "is_checked",
   "client_type",
   "is_highlighted",
   "comment_count",
   "notif_total_count",
   "notif_pendente_count",
   "notif_atendida_count",
   "cond_atendidas_count",
   "cond_a_vencer_count",
   "cond_vencidas_count",
   "notif_item_atendido_count",
   "notif_item_pendente_count",
   "notif_item_vencido_count",
   "pending_ciencia_count"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  },
  "touch": true
 },
 "collaborator_comments": {
  "columns": {
   "id": "uuid",
   "collaborator_name": "text",
   "author_name": "text",
   "comment_text": "text",
   "context": "text",
   "is_read": "bool",
   "read_at": "ts",
   "read_by": "text",
   "is_archived": "bool",
   "archived_at": "ts",
   "archived_by": "text",
   "created_at": "ts",
   "updated_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "context": "observacao",
   "is_read": false,
   "is_archived": false
  },
  "notNull": [
   "id",
   "collaborator_name",
   "author_name",
   "comment_text",
   "context",
   "is_read",
   "is_archived",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  },
  "touch": true
 },
 "collaborators": {
  "columns": {
   "id": "uuid",
   "name": "text",
   "email": "text",
   "color": "text",
   "initials": "text",
   "user_id": "uuid",
   "is_active": "bool",
   "created_at": "ts",
   "updated_at": "ts",
   "role": "text",
   "is_central_only": "bool",
   "is_service_account": "bool",
   "photo_url": "text"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "collaborators_user_id_fkey",
    "columns": [
     "user_id"
    ],
    "refTable": "auth_users",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "email"
   ],
   [
    "name"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "color": "#6366f1",
   "is_active": true,
   "role": "colaborador",
   "is_central_only": false,
   "is_service_account": false
  },
  "notNull": [
   "id",
   "name",
   "color",
   "initials",
   "is_active",
   "created_at",
   "updated_at",
   "role",
   "is_central_only",
   "is_service_account"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  },
  "touch": true
 },
 "deliverable_items": {
  "columns": {
   "id": "uuid",
   "deliverable_id": "uuid",
   "item_type": "text",
   "item_id": "uuid",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "deliverable_items_deliverable_id_fkey",
    "columns": [
     "deliverable_id"
    ],
    "refTable": "deliverables",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "deliverable_id",
    "item_type",
    "item_id"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "deliverable_id",
   "item_type",
   "item_id",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  }
 },
 "deliverable_ratings": {
  "columns": {
   "id": "uuid",
   "deliverable_id": "uuid",
   "rater_name": "text",
   "rating_type": "text",
   "value": "int",
   "created_at": "ts",
   "updated_at": "ts",
   "star_transaction_version": "uuid"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "deliverable_ratings_deliverable_id_fkey",
    "columns": [
     "deliverable_id"
    ],
    "refTable": "deliverables",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "deliverable_id",
    "rater_name"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "value": 1
  },
  "notNull": [
   "id",
   "deliverable_id",
   "rater_name",
   "rating_type",
   "value",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  },
  "touch": true
 },
 "deliverables": {
  "columns": {
   "id": "uuid",
   "name": "text",
   "description": "text",
   "assigned_to": "json",
   "due_date": "date",
   "status": "text",
   "created_by": "text",
   "created_at": "ts",
   "updated_at": "ts",
   "completed_at": "ts",
   "requester": "text",
   "client_id": "uuid",
   "source_priority_id": "uuid",
   "source_task_id": "uuid"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "deliverables_client_id_fkey",
    "columns": [
     "client_id"
    ],
    "refTable": "clients",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "deliverables_source_priority_id_fkey",
    "columns": [
     "source_priority_id"
    ],
    "refTable": "priorities",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "deliverables_source_task_id_fkey",
    "columns": [
     "source_task_id"
    ],
    "refTable": "tasks",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "source_priority_id"
   ],
   [
    "source_task_id"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "assigned_to": "[]",
   "status": "concluido"
  },
  "notNull": [
   "id",
   "name",
   "assigned_to",
   "status",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  },
  "touch": true
 },
 "master_plan_capability_development_plans": {
  "columns": {
   "collaborator_id": "uuid",
   "capability_code": "text",
   "target_level": "int",
   "created_at": "ts",
   "updated_at": "ts",
   "updated_by": "uuid"
  },
  "pk": [
   "collaborator_id",
   "capability_code"
  ],
  "fks": [
   {
    "name": "master_plan_capability_development_plans_capability_code_fkey",
    "columns": [
     "capability_code"
    ],
    "refTable": "master_plan_capability_library",
    "refColumns": [
     "code"
    ]
   },
   {
    "name": "master_plan_capability_development_plans_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "master_plan_capability_development_plans_updated_by_fkey",
    "columns": [
     "updated_by"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {},
  "notNull": [
   "collaborator_id",
   "capability_code",
   "target_level",
   "created_at",
   "updated_at",
   "updated_by"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_capability_library": {
  "columns": {
   "code": "text",
   "payload": "json",
   "criteria": "json",
   "source_sha256": "text",
   "created_at": "ts"
  },
  "pk": [
   "code"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "code",
   "payload",
   "criteria",
   "source_sha256",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_certification_requests": {
  "columns": {
   "id": "uuid",
   "collaborator_id": "uuid",
   "capability_code": "text",
   "target_level": "int",
   "status": "text",
   "responses": "json",
   "reviews": "json",
   "created_at": "ts",
   "updated_at": "ts",
   "submitted_at": "ts",
   "decided_at": "ts",
   "reviewed_by": "uuid"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "master_plan_certification_requests_capability_code_fkey",
    "columns": [
     "capability_code"
    ],
    "refTable": "master_plan_capability_library",
    "refColumns": [
     "code"
    ]
   },
   {
    "name": "master_plan_certification_requests_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "master_plan_certification_requests_reviewed_by_fkey",
    "columns": [
     "reviewed_by"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "status": "draft",
   "responses": "{}",
   "reviews": "{}"
  },
  "notNull": [
   "id",
   "collaborator_id",
   "capability_code",
   "target_level",
   "status",
   "responses",
   "reviews",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_document_revisions": {
  "columns": {
   "document_key": "text",
   "revision": "int",
   "payload": "json",
   "archived_at": "ts"
  },
  "pk": [
   "document_key",
   "revision"
  ],
  "fks": [
   {
    "name": "master_plan_document_revisions_document_key_fkey",
    "columns": [
     "document_key"
    ],
    "refTable": "master_plan_documents",
    "refColumns": [
     "document_key"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "archived_at": "now"
  },
  "literals": {},
  "notNull": [
   "document_key",
   "revision",
   "payload",
   "archived_at"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_documents": {
  "columns": {
   "document_key": "text",
   "revision": "int",
   "payload": "json",
   "updated_at": "ts"
  },
  "pk": [
   "document_key"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "updated_at": "now"
  },
  "literals": {
   "revision": 0
  },
  "notNull": [
   "document_key",
   "revision",
   "payload",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "((document_key = 'universo-ramos'))",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  },
  "touch": true
 },
 "master_plan_journey_events": {
  "columns": {
   "id": "uuid",
   "request_id": "uuid",
   "actor_collaborator_id": "uuid",
   "event_type": "text",
   "payload": "json",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "master_plan_journey_events_actor_collaborator_id_fkey",
    "columns": [
     "actor_collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "master_plan_journey_events_request_id_fkey",
    "columns": [
     "request_id"
    ],
    "refTable": "master_plan_certification_requests",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "request_id",
   "actor_collaborator_id",
   "event_type",
   "payload",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_journey_settings": {
  "columns": {
   "settings_key": "text",
   "self_assessment_interval_days": "int",
   "initial_self_assessment_target": "int",
   "updated_at": "ts",
   "updated_by": "uuid"
  },
  "pk": [
   "settings_key"
  ],
  "fks": [
   {
    "name": "master_plan_journey_settings_updated_by_fkey",
    "columns": [
     "updated_by"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "updated_at": "now"
  },
  "literals": {
   "self_assessment_interval_days": 15,
   "initial_self_assessment_target": 3
  },
  "notNull": [
   "settings_key",
   "self_assessment_interval_days",
   "initial_self_assessment_target",
   "updated_at"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_library_metadata": {
  "columns": {
   "library_key": "text",
   "payload": "json",
   "source_sha256": "text",
   "created_at": "ts"
  },
  "pk": [
   "library_key"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "library_key",
   "payload",
   "source_sha256",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_manual_catalog_source": {
  "columns": {
   "catalog_key": "text",
   "source_file": "text",
   "source_sha256": "text",
   "imported_at": "ts"
  },
  "pk": [
   "catalog_key"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "imported_at": "now"
  },
  "literals": {},
  "notNull": [
   "catalog_key",
   "source_file",
   "source_sha256",
   "imported_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_manual_essential_functions": {
  "columns": {
   "sector_id": "text",
   "function_id": "text",
   "display_order": "int"
  },
  "pk": [
   "sector_id",
   "function_id"
  ],
  "fks": [
   {
    "name": "master_plan_manual_essential_functions_function_id_fkey",
    "columns": [
     "function_id"
    ],
    "refTable": "master_plan_manual_items",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "master_plan_manual_essential_functions_sector_id_fkey",
    "columns": [
     "sector_id"
    ],
    "refTable": "master_plan_manual_items",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "sector_id",
    "display_order"
   ]
  ],
  "defaults": {},
  "literals": {},
  "notNull": [
   "sector_id",
   "function_id",
   "display_order"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_manual_items": {
  "columns": {
   "id": "text",
   "kind": "text",
   "name": "text",
   "classification": "text",
   "origin": "text",
   "source": "text",
   "nucleus_id": "text",
   "sector_id": "text",
   "area_id": "text",
   "primary_function_id": "text",
   "official_source_id": "text",
   "nature": "text",
   "content": "json",
   "requirements": "json",
   "levels": "json"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "master_plan_manual_items_area_id_fkey",
    "columns": [
     "area_id"
    ],
    "refTable": "master_plan_manual_items",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "master_plan_manual_items_nucleus_id_fkey",
    "columns": [
     "nucleus_id"
    ],
    "refTable": "master_plan_manual_items",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "master_plan_manual_items_primary_function_id_fkey",
    "columns": [
     "primary_function_id"
    ],
    "refTable": "master_plan_manual_items",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "master_plan_manual_items_sector_id_fkey",
    "columns": [
     "sector_id"
    ],
    "refTable": "master_plan_manual_items",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {},
  "literals": {
   "classification": "",
   "origin": "",
   "source": "",
   "official_source_id": "",
   "nature": "",
   "content": "{}",
   "requirements": "[]",
   "levels": "[]"
  },
  "notNull": [
   "id",
   "kind",
   "name",
   "classification",
   "origin",
   "source",
   "official_source_id",
   "nature",
   "content",
   "requirements",
   "levels"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_manual_links": {
  "columns": {
   "id": "text",
   "kind": "text",
   "from_id": "text",
   "to_id": "text",
   "classification": "text",
   "content": "json"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "master_plan_manual_links_from_id_fkey",
    "columns": [
     "from_id"
    ],
    "refTable": "master_plan_manual_items",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "master_plan_manual_links_to_id_fkey",
    "columns": [
     "to_id"
    ],
    "refTable": "master_plan_manual_items",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "kind",
    "from_id",
    "to_id"
   ]
  ],
  "defaults": {},
  "literals": {
   "classification": "",
   "content": "{}"
  },
  "notNull": [
   "id",
   "kind",
   "from_id",
   "to_id",
   "classification",
   "content"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_manual_sector_aliases": {
  "columns": {
   "normalized_alias": "text",
   "sector_id": "text"
  },
  "pk": [
   "normalized_alias"
  ],
  "fks": [
   {
    "name": "master_plan_manual_sector_aliases_sector_id_fkey",
    "columns": [
     "sector_id"
    ],
    "refTable": "master_plan_manual_items",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {},
  "literals": {},
  "notNull": [
   "normalized_alias",
   "sector_id"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_responsibility_claims": {
  "columns": {
   "id": "uuid",
   "collaborator_id": "uuid",
   "responsibility_source_id": "text",
   "status": "text",
   "requested_at": "ts",
   "decided_at": "ts",
   "decided_by": "uuid",
   "decision_note": "text"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "master_plan_responsibility_claims_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "master_plan_responsibility_claims_decided_by_fkey",
    "columns": [
     "decided_by"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "master_plan_responsibility_claims_responsibility_source_id_fkey",
    "columns": [
     "responsibility_source_id"
    ],
    "refTable": "master_plan_responsibility_library",
    "refColumns": [
     "source_id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "requested_at": "now"
  },
  "literals": {
   "status": "requested",
   "decision_note": ""
  },
  "notNull": [
   "id",
   "collaborator_id",
   "responsibility_source_id",
   "status",
   "requested_at",
   "decision_note"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_responsibility_library": {
  "columns": {
   "source_id": "text",
   "payload": "json",
   "source_sha256": "text",
   "created_at": "ts"
  },
  "pk": [
   "source_id"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "source_id",
   "payload",
   "source_sha256",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_self_assessments": {
  "columns": {
   "id": "uuid",
   "collaborator_id": "uuid",
   "capability_code": "text",
   "answers": "json",
   "indicated_level": "int",
   "comment": "text",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "master_plan_self_assessments_capability_code_fkey",
    "columns": [
     "capability_code"
    ],
    "refTable": "master_plan_capability_library",
    "refColumns": [
     "code"
    ]
   },
   {
    "name": "master_plan_self_assessments_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "collaborator_id",
   "capability_code",
   "answers",
   "comment",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_team_certifications": {
  "columns": {
   "collaborator_id": "uuid",
   "capability_code": "text",
   "certified_level": "int",
   "certified_by": "uuid",
   "certified_at": "ts",
   "updated_at": "ts"
  },
  "pk": [
   "collaborator_id",
   "capability_code"
  ],
  "fks": [
   {
    "name": "master_plan_team_certifications_capability_code_fkey",
    "columns": [
     "capability_code"
    ],
    "refTable": "master_plan_capability_library",
    "refColumns": [
     "code"
    ]
   },
   {
    "name": "master_plan_team_certifications_certified_by_fkey",
    "columns": [
     "certified_by"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "master_plan_team_certifications_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "certified_at": "now",
   "updated_at": "now"
  },
  "literals": {},
  "notNull": [
   "collaborator_id",
   "capability_code",
   "certified_level",
   "certified_by",
   "certified_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "master_plan_team_training_requests": {
  "columns": {
   "collaborator_id": "uuid",
   "capability_code": "text",
   "target_level": "int",
   "status": "text",
   "requested_by": "uuid",
   "requested_at": "ts",
   "updated_at": "ts"
  },
  "pk": [
   "collaborator_id",
   "capability_code"
  ],
  "fks": [
   {
    "name": "master_plan_team_training_requests_capability_code_fkey",
    "columns": [
     "capability_code"
    ],
    "refTable": "master_plan_capability_library",
    "refColumns": [
     "code"
    ]
   },
   {
    "name": "master_plan_team_training_requests_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "master_plan_team_training_requests_requested_by_fkey",
    "columns": [
     "requested_by"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "requested_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "status": "requested"
  },
  "notNull": [
   "collaborator_id",
   "capability_code",
   "target_level",
   "status",
   "requested_by",
   "requested_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "municipalities": {
  "columns": {
   "id": "uuid",
   "name": "text",
   "state": "text",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [],
  "uniques": [
   [
    "name",
    "state"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "name",
   "state",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  }
 },
 "panel_links": {
  "columns": {
   "id": "uuid",
   "name": "text",
   "description": "text",
   "url": "text",
   "panel_type": "text",
   "display_order": "int",
   "is_active": "bool",
   "icon_name": "text",
   "created_at": "ts",
   "updated_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "panel_type": "Operacional",
   "display_order": 0,
   "is_active": true
  },
  "notNull": [
   "id",
   "name",
   "url",
   "panel_type",
   "display_order",
   "is_active",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  },
  "touch": true
 },
 "pdf_client_aliases": {
  "columns": {
   "id": "uuid",
   "alias_normalized": "text",
   "client_id": "uuid",
   "created_by": "text",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "pdf_client_aliases_client_id_fkey",
    "columns": [
     "client_id"
    ],
    "refTable": "clients",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "alias_normalized"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {
   "created_by": "Sistema"
  },
  "notNull": [
   "id",
   "alias_normalized",
   "client_id",
   "created_by",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  }
 },
 "pdf_detected_clients": {
  "columns": {
   "id": "uuid",
   "pdf_import_id": "uuid",
   "client_name_raw": "text",
   "client_name_normalized": "text",
   "matched_client_id": "uuid",
   "match_status": "text",
   "match_score": "num",
   "source_pages": "json",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "pdf_detected_clients_matched_client_id_fkey",
    "columns": [
     "matched_client_id"
    ],
    "refTable": "clients",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "pdf_detected_clients_pdf_import_id_fkey",
    "columns": [
     "pdf_import_id"
    ],
    "refTable": "pdf_imports",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {
   "match_status": "pending"
  },
  "notNull": [
   "id",
   "pdf_import_id",
   "client_name_raw",
   "client_name_normalized",
   "match_status",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  }
 },
 "pdf_imports": {
  "columns": {
   "id": "uuid",
   "file_name": "text",
   "file_url": "text",
   "file_hash": "text",
   "file_size": "int",
   "imported_by": "text",
   "status": "text",
   "report_period_year": "int",
   "report_period_month": "int",
   "raw_metadata": "json",
   "total_clients_detected": "int",
   "total_clients_matched": "int",
   "total_clients_pending": "int",
   "total_clients_unmatched": "int",
   "error_message": "text",
   "created_at": "ts",
   "updated_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "imported_by": "Sistema",
   "status": "uploaded",
   "total_clients_detected": 0,
   "total_clients_matched": 0,
   "total_clients_pending": 0,
   "total_clients_unmatched": 0
  },
  "notNull": [
   "id",
   "file_name",
   "imported_by",
   "status",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  },
  "touch": true
 },
 "pdf_metrics": {
  "columns": {
   "id": "uuid",
   "pdf_import_id": "uuid",
   "pdf_detected_client_id": "uuid",
   "client_id": "uuid",
   "metric_key": "text",
   "metric_label": "text",
   "metric_value_number": "num",
   "metric_value_text": "text",
   "metric_unit": "text",
   "source_pages": "json",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "pdf_metrics_client_id_fkey",
    "columns": [
     "client_id"
    ],
    "refTable": "clients",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "pdf_metrics_pdf_detected_client_id_fkey",
    "columns": [
     "pdf_detected_client_id"
    ],
    "refTable": "pdf_detected_clients",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "pdf_metrics_pdf_import_id_fkey",
    "columns": [
     "pdf_import_id"
    ],
    "refTable": "pdf_imports",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "pdf_import_id",
   "metric_key",
   "metric_label",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  }
 },
 "priorities": {
  "columns": {
   "id": "uuid",
   "title": "text",
   "description": "text",
   "client_id": "uuid",
   "assigned_to": "json",
   "due_date": "date",
   "status": "text",
   "weight": "int",
   "category": "text",
   "created_by": "text",
   "created_at": "ts",
   "updated_at": "ts",
   "completed_at": "ts",
   "source_task_id": "uuid",
   "universe_item_id": "text",
   "weight_changed_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "priorities_client_id_fkey",
    "columns": [
     "client_id"
    ],
    "refTable": "clients",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "priorities_source_task_id_fkey",
    "columns": [
     "source_task_id"
    ],
    "refTable": "tasks",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "priorities_universe_item_id_fkey",
    "columns": [
     "universe_item_id"
    ],
    "refTable": "master_plan_manual_items",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now",
   "weight_changed_at": "now"
  },
  "literals": {
   "assigned_to": "[]",
   "status": "aberta",
   "weight": 3
  },
  "notNull": [
   "id",
   "title",
   "assigned_to",
   "status",
   "weight",
   "created_at",
   "updated_at",
   "weight_changed_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  },
  "touch": true
 },
 "profiles": {
  "columns": {
   "id": "uuid",
   "user_id": "uuid",
   "display_name": "text",
   "avatar_url": "text",
   "collaborator_id": "uuid",
   "created_at": "ts",
   "updated_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "profiles_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "profiles_user_id_fkey",
    "columns": [
     "user_id"
    ],
    "refTable": "auth_users",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "user_id"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "user_id",
   "display_name",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": null,
    "check": null
   }
  },
  "touch": true
 },
 "star_settlement_items": {
  "columns": {
   "id": "uuid",
   "settlement_id": "uuid",
   "collaborator_id": "uuid",
   "balance_before": "int",
   "stars_settled": "int",
   "amount_brl": "num",
   "settlement_transaction_id": "uuid",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "star_settlement_items_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "star_settlement_items_settlement_id_fkey",
    "columns": [
     "settlement_id"
    ],
    "refTable": "star_settlements",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "star_settlement_items_settlement_transaction_id_fkey",
    "columns": [
     "settlement_transaction_id"
    ],
    "refTable": "star_transactions",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "settlement_id",
    "collaborator_id"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {
   "amount_brl": 0
  },
  "notNull": [
   "id",
   "settlement_id",
   "collaborator_id",
   "balance_before",
   "stars_settled",
   "amount_brl",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "star_settlements": {
  "columns": {
   "id": "uuid",
   "period_start": "date",
   "period_end": "date",
   "star_to_brl": "num",
   "total_stars": "int",
   "total_brl": "num",
   "notes": "text",
   "created_by": "text",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {
   "total_stars": 0,
   "total_brl": 0,
   "created_by": "Sistema"
  },
  "notNull": [
   "id",
   "total_stars",
   "total_brl",
   "created_by",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "star_transactions": {
  "columns": {
   "id": "uuid",
   "collaborator_id": "uuid",
   "amount": "int",
   "transaction_type": "text",
   "source_type": "text",
   "source_id": "uuid",
   "reason": "text",
   "created_by": "text",
   "reverses_transaction_id": "uuid",
   "settlement_id": "uuid",
   "idempotency_key": "text",
   "metadata": "json",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "star_transactions_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "star_transactions_reverses_transaction_id_fkey",
    "columns": [
     "reverses_transaction_id"
    ],
    "refTable": "star_transactions",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "star_transactions_settlement_id_fkey",
    "columns": [
     "settlement_id"
    ],
    "refTable": "star_settlements",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "idempotency_key"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {
   "created_by": "Sistema",
   "metadata": "{}"
  },
  "notNull": [
   "id",
   "collaborator_id",
   "amount",
   "transaction_type",
   "reason",
   "created_by",
   "idempotency_key",
   "metadata",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "system_settings": {
  "columns": {
   "key": "text",
   "value": "json",
   "description": "text",
   "updated_at": "ts",
   "updated_by": "uuid"
  },
  "pk": [
   "key"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "updated_at": "now"
  },
  "literals": {},
  "notNull": [
   "key",
   "value",
   "updated_at"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "task_dependencies": {
  "columns": {
   "task_id": "uuid",
   "depends_on_task_id": "uuid",
   "created_at": "ts"
  },
  "pk": [
   "task_id",
   "depends_on_task_id"
  ],
  "fks": [
   {
    "name": "task_dependencies_depends_on_task_id_fkey",
    "columns": [
     "depends_on_task_id"
    ],
    "refTable": "tasks",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "task_dependencies_task_id_fkey",
    "columns": [
     "task_id"
    ],
    "refTable": "tasks",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "task_id",
   "depends_on_task_id",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  }
 },
 "task_priority_policies": {
  "columns": {
   "id": "bool",
   "enabled": "bool",
   "promotion_after_days": "int",
   "weight_step_days": "int",
   "maximum_weight": "int",
   "updated_at": "ts",
   "updated_by": "text"
  },
  "pk": [
   "id"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "updated_at": "now"
  },
  "literals": {
   "id": true,
   "enabled": true,
   "promotion_after_days": 45,
   "weight_step_days": 15,
   "maximum_weight": 5
  },
  "notNull": [
   "id",
   "enabled",
   "promotion_after_days",
   "weight_step_days",
   "maximum_weight",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": null
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": false
  }
 },
 "task_templates": {
  "columns": {
   "id": "uuid",
   "name": "text",
   "description": "text",
   "default_title": "text",
   "default_description": "text",
   "default_priority": "text",
   "subtasks": "json",
   "is_active": "bool",
   "created_at": "ts",
   "updated_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [],
  "uniques": [
   [
    "name"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "default_priority": "normal",
   "subtasks": "[]",
   "is_active": true
  },
  "notNull": [
   "id",
   "name",
   "default_title",
   "default_priority",
   "subtasks",
   "is_active",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  }
 },
 "tasks": {
  "columns": {
   "id": "uuid",
   "client_id": "uuid",
   "title": "text",
   "completed": "bool",
   "assigned_to": "json",
   "created_at": "ts",
   "completed_at": "ts",
   "due_date": "date",
   "priority": "text",
   "priority_id": "uuid",
   "modality": "text",
   "description": "text",
   "status": "text",
   "parent_task_id": "uuid",
   "sort_order": "int",
   "source_comment_id": "uuid",
   "recurrence": "text",
   "recurrence_origin_id": "uuid",
   "updated_at": "ts",
   "scheduled_for": "date",
   "external_url": "text",
   "created_by": "text",
   "priority_changed_at": "ts",
   "weight": "int",
   "weight_changed_at": "ts",
   "recurrence_interval": "int",
   "recurrence_unit": "text",
   "recurrence_anchor_date": "date",
   "recurrence_anchor_label": "text",
   "recurrence_first": "text",
   "recurrence_end_date": "date",
   "recurrence_max_count": "int",
   "recurrence_lead_days": "int",
   "recurrence_paused_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "tasks_client_id_fkey",
    "columns": [
     "client_id"
    ],
    "refTable": "clients",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "tasks_parent_task_id_fkey",
    "columns": [
     "parent_task_id"
    ],
    "refTable": "tasks",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "tasks_priority_id_fkey",
    "columns": [
     "priority_id"
    ],
    "refTable": "priorities",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "tasks_recurrence_origin_id_fkey",
    "columns": [
     "recurrence_origin_id"
    ],
    "refTable": "tasks",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "tasks_source_comment_id_fkey",
    "columns": [
     "source_comment_id"
    ],
    "refTable": "client_comments",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now",
   "priority_changed_at": "now",
   "weight_changed_at": "now"
  },
  "literals": {
   "completed": false,
   "assigned_to": "[]",
   "priority": "normal",
   "modality": "levantamento",
   "status": "pendente",
   "sort_order": 0,
   "recurrence": "none",
   "weight": 2,
   "recurrence_lead_days": 0
  },
  "notNull": [
   "id",
   "client_id",
   "title",
   "completed",
   "assigned_to",
   "created_at",
   "priority",
   "modality",
   "status",
   "sort_order",
   "recurrence",
   "updated_at",
   "priority_changed_at",
   "weight",
   "weight_changed_at",
   "recurrence_lead_days"
  ],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": {
    "using": null,
    "check": "true"
   },
   "PATCH": {
    "using": "true",
    "check": "true"
   },
   "DELETE": {
    "using": "true",
    "check": null
   }
  },
  "touch": true
 },
 "user_roles": {
  "columns": {
   "id": "uuid",
   "user_id": "uuid",
   "role": "enum:app_role",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "user_roles_user_id_fkey",
    "columns": [
     "user_id"
    ],
    "refTable": "auth_users",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "user_id",
    "role"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "user_id",
   "role",
   "created_at"
  ],
  "access": {
   "GET": {
    "using": null,
    "check": null
   },
   "POST": {
    "using": null,
    "check": null
   },
   "PATCH": {
    "using": null,
    "check": null
   },
   "DELETE": {
    "using": null,
    "check": null
   }
  }
 },
 "radar_team_private_alert_admins": {
  "columns": {
   "collaborator_id": "uuid"
  },
  "pk": [
   "collaborator_id"
  ],
  "fks": [
   {
    "name": "alert_admins_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {},
  "literals": {},
  "notNull": [
   "collaborator_id"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "radar_team_private_alert_client_access": {
  "columns": {
   "client_id": "uuid",
   "collaborator_id": "uuid"
  },
  "pk": [
   "collaborator_id",
   "client_id"
  ],
  "fks": [
   {
    "name": "alert_client_access_client_id_fkey",
    "columns": [
     "client_id"
    ],
    "refTable": "clients",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "alert_client_access_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {},
  "literals": {},
  "notNull": [
   "client_id",
   "collaborator_id"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "radar_team_private_alerts": {
  "columns": {
   "external_key": "text",
   "client_name": "text",
   "category": "text",
   "title": "text",
   "summary": "text",
   "next_step": "text",
   "state": "text",
   "date_on": "date",
   "date_kind": "text",
   "updated_at": "ts"
  },
  "pk": [
   "external_key"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "updated_at": "now"
  },
  "literals": {},
  "notNull": [
   "external_key",
   "client_name",
   "category",
   "title",
   "summary",
   "next_step",
   "state",
   "updated_at"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "radar_team_private_client_alert_events": {
  "columns": {
   "id": "int",
   "alert_id": "uuid",
   "operation": "text",
   "before_data": "json",
   "after_data": "json",
   "actor_collaborator_id": "uuid",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "alert_id",
   "operation",
   "after_data",
   "created_at"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "radar_team_private_client_alerts": {
  "columns": {
   "id": "uuid",
   "integration_id": "text",
   "event_key": "text",
   "client_id": "uuid",
   "client_name_reported": "text",
   "unit": "text",
   "process_ref": "text",
   "alert_type": "text",
   "event_kind": "text",
   "summary": "text",
   "original_date": "date",
   "status": "text",
   "proven_deadline": "date",
   "deadline_evidence": "text",
   "next_step": "text",
   "source_ref": "text",
   "created_by_collaborator_id": "uuid",
   "updated_by_collaborator_id": "uuid",
   "review_state": "text",
   "review_reason": "text",
   "is_historical": "bool",
   "notify": "bool",
   "created_at": "ts",
   "updated_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [
   {
    "name": "client_alerts_client_id_fkey",
    "columns": [
     "client_id"
    ],
    "refTable": "clients",
    "refColumns": [
     "id"
    ]
   },
   {
    "name": "client_alerts_integration_id_fkey",
    "columns": [
     "integration_id"
    ],
    "refTable": "radar_team_private_integrations",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [
   [
    "integration_id",
    "event_key"
   ]
  ],
  "defaults": {
   "id": "uuid",
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "is_historical": false,
   "notify": false
  },
  "notNull": [
   "id",
   "integration_id",
   "event_key",
   "client_name_reported",
   "unit",
   "process_ref",
   "alert_type",
   "event_kind",
   "summary",
   "original_date",
   "status",
   "next_step",
   "review_state",
   "is_historical",
   "notify",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "radar_team_private_confirmed_client_units": {
  "columns": {
   "client_id": "uuid",
   "unit_normalized": "text"
  },
  "pk": [
   "client_id",
   "unit_normalized"
  ],
  "fks": [
   {
    "name": "confirmed_client_units_client_id_fkey",
    "columns": [
     "client_id"
    ],
    "refTable": "clients",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {},
  "literals": {},
  "notNull": [
   "client_id",
   "unit_normalized"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "radar_team_private_integrations": {
  "columns": {
   "id": "text",
   "label": "text",
   "enabled": "bool",
   "created_at": "ts",
   "last_used_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "created_at": "now"
  },
  "literals": {
   "enabled": true
  },
  "notNull": [
   "id",
   "label",
   "enabled",
   "created_at"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "radar_team_private_pin_accounts": {
  "columns": {
   "collaborator_id": "uuid",
   "enabled": "bool",
   "pin_hash": "text",
   "enrollment_hash": "text",
   "enrollment_expires_at": "ts",
   "failures": "int",
   "blocked_until": "ts"
  },
  "pk": [
   "collaborator_id"
  ],
  "fks": [
   {
    "name": "pin_accounts_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {},
  "literals": {
   "enabled": true,
   "failures": 0
  },
  "notNull": [
   "collaborator_id",
   "enabled",
   "failures"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "radar_team_private_ramon_oauth_events": {
  "columns": {
   "id": "int",
   "user_id": "uuid",
   "collaborator_id": "uuid",
   "action": "text",
   "created_at": "ts"
  },
  "pk": [
   "id"
  ],
  "fks": [],
  "uniques": [],
  "defaults": {
   "created_at": "now"
  },
  "literals": {},
  "notNull": [
   "id",
   "user_id",
   "action",
   "created_at"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "radar_team_private_ramon_oauth_grants": {
  "columns": {
   "user_id": "uuid",
   "collaborator_id": "uuid",
   "enabled": "bool",
   "created_at": "ts",
   "updated_at": "ts"
  },
  "pk": [
   "user_id"
  ],
  "fks": [
   {
    "name": "ramon_oauth_grants_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "collaborators",
    "refColumns": [
     "id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {
   "created_at": "now",
   "updated_at": "now"
  },
  "literals": {
   "enabled": true
  },
  "notNull": [
   "user_id",
   "collaborator_id",
   "enabled",
   "created_at",
   "updated_at"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "radar_team_private_sessions": {
  "columns": {
   "token_hash": "text",
   "collaborator_id": "uuid",
   "expires_at": "ts"
  },
  "pk": [
   "token_hash"
  ],
  "fks": [
   {
    "name": "sessions_collaborator_id_fkey",
    "columns": [
     "collaborator_id"
    ],
    "refTable": "radar_team_private_pin_accounts",
    "refColumns": [
     "collaborator_id"
    ]
   }
  ],
  "uniques": [],
  "defaults": {},
  "literals": {},
  "notNull": [
   "token_hash",
   "collaborator_id",
   "expires_at"
  ],
  "access": {
   "GET": false,
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "audit_campaign_summary": {
  "view": true,
  "columns": {
   "audit_id": "uuid",
   "total_clients": "int",
   "pending": "int",
   "in_progress": "int",
   "completed": "int",
   "validated": "int",
   "progress": "int"
  },
  "pk": [],
  "fks": [],
  "uniques": [],
  "defaults": {},
  "literals": {},
  "notNull": [],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "challenge_summary": {
  "view": true,
  "columns": {
   "challenge_id": "uuid",
   "participant_count": "int",
   "linked_item_count": "int",
   "effective_status": "text"
  },
  "pk": [],
  "fks": [],
  "uniques": [],
  "defaults": {},
  "literals": {},
  "notNull": [],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "collaborator_performance_all_time": {
  "view": true,
  "columns": {
   "collaborator_id": "uuid",
   "collaborator_name": "text",
   "collaborator_color": "text",
   "photo_url": "text",
   "tasks_total": "int",
   "tasks_completed": "int",
   "tasks_overdue": "int",
   "priorities_total": "int",
   "priorities_completed": "int",
   "deliverables_total": "int",
   "deliverables_completed": "int",
   "comments_authored": "int",
   "audits_assigned": "int",
   "audits_completed": "int",
   "challenges_active": "int",
   "challenges_won": "int",
   "clients_linked": "int",
   "official_star_balance": "int"
  },
  "pk": [],
  "fks": [],
  "uniques": [],
  "defaults": {},
  "literals": {},
  "notNull": [],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "collaborator_performance_monthly": {
  "view": true,
  "columns": {
   "collaborator_id": "uuid",
   "month_start": "date",
   "tasks_completed": "int",
   "comments_authored": "int",
   "stars_delta": "int"
  },
  "pk": [],
  "fks": [],
  "uniques": [],
  "defaults": {},
  "literals": {},
  "notNull": [],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "collaborator_star_balances": {
  "view": true,
  "columns": {
   "collaborator_id": "uuid",
   "collaborator_name": "text",
   "collaborator_color": "text",
   "photo_url": "text",
   "balance": "int",
   "credits": "int",
   "debits": "int"
  },
  "pk": [],
  "fks": [],
  "uniques": [],
  "defaults": {},
  "literals": {},
  "notNull": [],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 },
 "star_treasury_summary": {
  "view": true,
  "columns": {
   "collective_balance": "int",
   "total_credits": "int",
   "total_debits": "int",
   "transaction_count": "int"
  },
  "pk": [],
  "fks": [],
  "uniques": [],
  "defaults": {},
  "literals": {},
  "notNull": [],
  "access": {
   "GET": {
    "using": "true",
    "check": null
   },
   "POST": false,
   "PATCH": false,
   "DELETE": false
  }
 }
};
