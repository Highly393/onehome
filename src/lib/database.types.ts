
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "activity": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"entity_id": string | null,"entity_type": string,"household_id": string,"id": number,"summary": string,"verb": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type": string,"household_id": string,"id"?: never,"summary": string,"verb": string
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string,"household_id"?: string,"id"?: never,"summary"?: string,"verb"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"announcement_reads": {
                  Row: {
                    "announcement_id": string,"read_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "announcement_id": string,"read_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "announcement_id"?: string,"read_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcement_reads_announcement_id_fkey"
      columns: ["announcement_id"]
isOneToOne: false
      referencedRelation: "announcements"
      referencedColumns: ["id"]
    }
                  ]
                },"announcements": {
                  Row: {
                    "author_id": string | null,"body": string,"created_at": string,"household_id": string,"id": string,"is_important": boolean,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"body": string,"created_at"?: string,"household_id": string,"id"?: string,"is_important"?: boolean,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string | null,"body"?: string,"created_at"?: string,"household_id"?: string,"id"?: string,"is_important"?: boolean,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcements_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"conversation_members": {
                  Row: {
                    "conversation_id": string,"last_read_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "conversation_id": string,"last_read_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "conversation_id"?: string,"last_read_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversation_members_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "created_at": string,"created_by": string | null,"household_id": string,"id": string,"kind": Database["public"]['Enums']["conversation_kind"],"last_message_at": string | null,"title": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"household_id": string,"id"?: string,"kind"?: Database["public"]['Enums']["conversation_kind"],"last_message_at"?: string | null,"title"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"household_id"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["conversation_kind"],"last_message_at"?: string | null,"title"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"crash_reports": {
                  Row: {
                    "app_version": string | null,"created_at": string,"fatal": boolean,"id": number,"message": string,"platform": string,"screen": string | null,"stack": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "app_version"?: string | null,"created_at"?: string,"fatal"?: boolean,"id"?: never,"message": string,"platform": string,"screen"?: string | null,"stack"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "app_version"?: string | null,"created_at"?: string,"fatal"?: boolean,"id"?: never,"message"?: string,"platform"?: string,"screen"?: string | null,"stack"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"event_members": {
                  Row: {
                    "event_id": string,"household_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"household_id": string,"user_id": string
                  }
                  Update: {
                    "event_id"?: string,"household_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_members_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_members_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "all_day": boolean,"category": Database["public"]['Enums']["event_category"],"created_at": string,"created_by": string | null,"description": string | null,"ends_at": string,"household_id": string,"id": string,"location": string | null,"recurrence": Database["public"]['Enums']["recurrence_rule"],"recurrence_until": string | null,"starts_at": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "all_day"?: boolean,"category"?: Database["public"]['Enums']["event_category"],"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"ends_at": string,"household_id": string,"id"?: string,"location"?: string | null,"recurrence"?: Database["public"]['Enums']["recurrence_rule"],"recurrence_until"?: string | null,"starts_at": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "all_day"?: boolean,"category"?: Database["public"]['Enums']["event_category"],"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"ends_at"?: string,"household_id"?: string,"id"?: string,"location"?: string | null,"recurrence"?: Database["public"]['Enums']["recurrence_rule"],"recurrence_until"?: string | null,"starts_at"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"food_profiles": {
                  Row: {
                    "allergies": (string)[],"cuisines": (string)[],"diet": string,"goal": string | null,"halal": boolean,"health": (string)[],"sealed": string | null,"updated_at": string,"user_id": string,"weight_kg": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allergies"?: (string)[],"cuisines"?: (string)[],"diet"?: string,"goal"?: string | null,"halal"?: boolean,"health"?: (string)[],"sealed"?: string | null,"updated_at"?: string,"user_id": string,"weight_kg"?: number | null
                  }
                  Update: {
                    "allergies"?: (string)[],"cuisines"?: (string)[],"diet"?: string,"goal"?: string | null,"halal"?: boolean,"health"?: (string)[],"sealed"?: string | null,"updated_at"?: string,"user_id"?: string,"weight_kg"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"food_rule_shares": {
                  Row: {
                    "household_id": string,"sealed": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "household_id": string,"sealed": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "household_id"?: string,"sealed"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "food_rule_shares_household_id_user_id_fkey"
      columns: ["household_id","user_id"]
isOneToOne: true
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"household_invitations": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"created_by": string | null,"email": string | null,"expires_at": string,"household_id": string,"id": string,"revoked_at": string | null,"role": Database["public"]['Enums']["household_role"],"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"expires_at"?: string,"household_id": string,"id"?: string,"revoked_at"?: string | null,"role": Database["public"]['Enums']["household_role"],"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"expires_at"?: string,"household_id"?: string,"id"?: string,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["household_role"],"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_invitations_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"household_key_locks": {
                  Row: {
                    "household_id": string,"locked": string,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  Insert: {
                    "household_id": string,"locked": string,"updated_at"?: string,"updated_by"?: string | null,"version": number
                  }
                  Update: {
                    "household_id"?: string,"locked"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: []
                },"household_key_versions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"household_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"household_id": string,"version": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"household_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_key_versions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"household_keys": {
                  Row: {
                    "created_at": string,"household_id": string,"user_id": string,"version": number,"wrapped": string,"wrapped_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"user_id": string,"version": number,"wrapped": string,"wrapped_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"user_id"?: string,"version"?: number,"wrapped"?: string,"wrapped_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_keys_household_id_user_id_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    },{
      foreignKeyName: "household_keys_household_id_version_fkey"
      columns: ["household_id","version"]
isOneToOne: false
      referencedRelation: "household_key_versions"
      referencedColumns: ["household_id","version"]
    }
                  ]
                },"household_members": {
                  Row: {
                    "household_id": string,"joined_at": string,"role": Database["public"]['Enums']["household_role"],"title": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "household_id": string,"joined_at"?: string,"role": Database["public"]['Enums']["household_role"],"title"?: string | null,"user_id": string
                  }
                  Update: {
                    "household_id"?: string,"joined_at"?: string,"role"?: Database["public"]['Enums']["household_role"],"title"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_members_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "household_members_profile_fk"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"household_safe_phrases": {
                  Row: {
                    "household_id": string,"phrase": string,"set_by": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "household_id": string,"phrase": string,"set_by"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "household_id"?: string,"phrase"?: string,"set_by"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_safe_phrases_household_id_fkey"
      columns: ["household_id"]
isOneToOne: true
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"households": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"key_rotation_needed": boolean,"kind": Database["public"]['Enums']["household_kind"],"name": string,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"key_rotation_needed"?: boolean,"kind"?: Database["public"]['Enums']["household_kind"],"name": string,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"key_rotation_needed"?: boolean,"kind"?: Database["public"]['Enums']["household_kind"],"name"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"library_items": {
                  Row: {
                    "adults_only": boolean,"body": string | null,"created_at": string,"created_by": string | null,"file_key_version": number | null,"file_meta": string | null,"file_path": string | null,"household_id": string,"id": string,"kind": Database["public"]['Enums']["library_kind"],"title": string,"updated_at": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "adults_only"?: boolean,"body"?: string | null,"created_at"?: string,"created_by"?: string | null,"file_key_version"?: number | null,"file_meta"?: string | null,"file_path"?: string | null,"household_id": string,"id"?: string,"kind"?: Database["public"]['Enums']["library_kind"],"title": string,"updated_at"?: string,"url"?: string | null
                  }
                  Update: {
                    "adults_only"?: boolean,"body"?: string | null,"created_at"?: string,"created_by"?: string | null,"file_key_version"?: number | null,"file_meta"?: string | null,"file_path"?: string | null,"household_id"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["library_kind"],"title"?: string,"updated_at"?: string,"url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "library_items_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"meal_options": {
                  Row: {
                    "created_at": string,"day": string,"household_id": string,"id": string,"recipe_id": string,"slot": string,"suggested_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"day": string,"household_id": string,"id"?: string,"recipe_id": string,"slot": string,"suggested_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"day"?: string,"household_id"?: string,"id"?: string,"recipe_id"?: string,"slot"?: string,"suggested_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_options_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"meal_plans": {
                  Row: {
                    "created_by": string | null,"day": string,"household_id": string,"id": string,"locked": boolean,"recipe_id": string,"servings": number,"slot": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_by"?: string | null,"day": string,"household_id": string,"id"?: string,"locked"?: boolean,"recipe_id": string,"servings"?: number,"slot": string,"updated_at"?: string
                  }
                  Update: {
                    "created_by"?: string | null,"day"?: string,"household_id"?: string,"id"?: string,"locked"?: boolean,"recipe_id"?: string,"servings"?: number,"slot"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_plans_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"meal_votes": {
                  Row: {
                    "created_at": string,"household_id": string,"option_id": string,"user_id": string,"vote": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"option_id": string,"user_id"?: string,"vote": number
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"option_id"?: string,"user_id"?: string,"vote"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_votes_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "meal_votes_option_id_fkey"
      columns: ["option_id"]
isOneToOne: false
      referencedRelation: "meal_options"
      referencedColumns: ["id"]
    }
                  ]
                },"member_locations": {
                  Row: {
                    "accuracy_m": number | null,"household_id": string,"latitude": number,"longitude": number,"place": string | null,"precise": boolean,"sealed": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy_m"?: number | null,"household_id": string,"latitude": number,"longitude": number,"place"?: string | null,"precise"?: boolean,"sealed"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "accuracy_m"?: number | null,"household_id"?: string,"latitude"?: number,"longitude"?: number,"place"?: string | null,"precise"?: boolean,"sealed"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_locations_member_fk"
      columns: ["household_id","user_id"]
isOneToOne: true
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"memories": {
                  Row: {
                    "created_at": string,"created_by": string,"happened_on": string,"household_id": string,"id": string,"note": string | null,"place": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"happened_on"?: string,"household_id": string,"id"?: string,"note"?: string | null,"place"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"happened_on"?: string,"household_id"?: string,"id"?: string,"note"?: string | null,"place"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memories_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"memory_hearts": {
                  Row: {
                    "created_at": string,"memory_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"memory_id": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"memory_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memory_hearts_memory_id_fkey"
      columns: ["memory_id"]
isOneToOne: false
      referencedRelation: "memories"
      referencedColumns: ["id"]
    }
                  ]
                },"memory_photos": {
                  Row: {
                    "created_at": string,"created_by": string,"height": number | null,"household_id": string,"id": string,"key_version": number,"memory_id": string,"path": string,"position": number,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"height"?: number | null,"household_id": string,"id"?: string,"key_version": number,"memory_id": string,"path": string,"position"?: number,"width"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"height"?: number | null,"household_id"?: string,"id"?: string,"key_version"?: number,"memory_id"?: string,"path"?: string,"position"?: number,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "memory_photos_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memory_photos_memory_id_fkey"
      columns: ["memory_id"]
isOneToOne: false
      referencedRelation: "memories"
      referencedColumns: ["id"]
    }
                  ]
                },"message_marks": {
                  Row: {
                    "conversation_id": string,"created_at": string,"kind": string,"message_id": string,"user_id": string,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "conversation_id": string,"created_at"?: string,"kind": string,"message_id": string,"user_id"?: string,"value": string
                  }
                  Update: {
                    "conversation_id"?: string,"created_at"?: string,"kind"?: string,"message_id"?: string,"user_id"?: string,"value"?: string
                  }
                  Relationships: [
                    
                  ]
                },"messages": {
                  Row: {
                    "attachment_kind": string | null,"attachment_meta": Json | null,"attachment_path": string | null,"body": string | null,"conversation_id": string,"created_at": string,"edited_at": string | null,"id": string,"reply_to": string | null,"sender_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attachment_kind"?: string | null,"attachment_meta"?: Json | null,"attachment_path"?: string | null,"body"?: string | null,"conversation_id": string,"created_at"?: string,"edited_at"?: string | null,"id"?: string,"reply_to"?: string | null,"sender_id"?: string | null
                  }
                  Update: {
                    "attachment_kind"?: string | null,"attachment_meta"?: Json | null,"attachment_path"?: string | null,"body"?: string | null,"conversation_id"?: string,"created_at"?: string,"edited_at"?: string | null,"id"?: string,"reply_to"?: string | null,"sender_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_reply_to_fkey"
      columns: ["reply_to"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_preferences": {
                  Row: {
                    "announcements": boolean,"chat": boolean,"events": boolean,"memories": boolean,"message_previews": boolean,"reminders": boolean,"tasks": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "announcements"?: boolean,"chat"?: boolean,"events"?: boolean,"memories"?: boolean,"message_previews"?: boolean,"reminders"?: boolean,"tasks"?: boolean,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "announcements"?: boolean,"chat"?: boolean,"events"?: boolean,"memories"?: boolean,"message_previews"?: boolean,"reminders"?: boolean,"tasks"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notifications": {
                  Row: {
                    "body": string | null,"created_at": string,"household_id": string,"id": string,"kind": string,"link": string | null,"read_at": string | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"created_at"?: string,"household_id": string,"id"?: string,"kind": string,"link"?: string | null,"read_at"?: string | null,"title": string,"user_id": string
                  }
                  Update: {
                    "body"?: string | null,"created_at"?: string,"household_id"?: string,"id"?: string,"kind"?: string,"link"?: string | null,"read_at"?: string | null,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"point_entries": {
                  Row: {
                    "amount": number,"approved": boolean,"claim_id": string | null,"created_at": string,"created_by": string | null,"decided_at": string | null,"decided_by": string | null,"household_id": string,"id": number,"kind": Database["public"]['Enums']["point_kind"],"note": string | null,"task_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"approved"?: boolean,"claim_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"household_id": string,"id"?: never,"kind": Database["public"]['Enums']["point_kind"],"note"?: string | null,"task_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "amount"?: number,"approved"?: boolean,"claim_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"household_id"?: string,"id"?: never,"kind"?: Database["public"]['Enums']["point_kind"],"note"?: string | null,"task_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "point_entries_claim_id_fkey"
      columns: ["claim_id"]
isOneToOne: false
      referencedRelation: "reward_claims"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "point_entries_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "point_entries_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_color": string,"created_at": string,"display_name": string,"id": string,"onboarded_at": string | null,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_color"?: string,"created_at"?: string,"display_name": string,"id": string,"onboarded_at"?: string | null,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "avatar_color"?: string,"created_at"?: string,"display_name"?: string,"id"?: string,"onboarded_at"?: string | null,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_tokens": {
                  Row: {
                    "platform": string | null,"token": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "platform"?: string | null,"token": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "platform"?: string | null,"token"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reminders": {
                  Row: {
                    "created_at": string,"created_by": string,"event_id": string | null,"household_id": string,"id": string,"is_done": boolean,"notes": string | null,"remind_at": string,"scope": Database["public"]['Enums']["reminder_scope"],"task_id": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"event_id"?: string | null,"household_id": string,"id"?: string,"is_done"?: boolean,"notes"?: string | null,"remind_at": string,"scope"?: Database["public"]['Enums']["reminder_scope"],"task_id"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"event_id"?: string | null,"household_id"?: string,"id"?: string,"is_done"?: boolean,"notes"?: string | null,"remind_at"?: string,"scope"?: Database["public"]['Enums']["reminder_scope"],"task_id"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminders_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reminders_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reminders_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"reward_claims": {
                  Row: {
                    "cost": number,"created_at": string,"decided_at": string | null,"decided_by": string | null,"household_id": string,"id": string,"reward_id": string | null,"status": Database["public"]['Enums']["claim_status"],"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cost": number,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"household_id": string,"id"?: string,"reward_id"?: string | null,"status"?: Database["public"]['Enums']["claim_status"],"title": string,"user_id": string
                  }
                  Update: {
                    "cost"?: number,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"household_id"?: string,"id"?: string,"reward_id"?: string | null,"status"?: Database["public"]['Enums']["claim_status"],"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reward_claims_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reward_claims_reward_id_fkey"
      columns: ["reward_id"]
isOneToOne: false
      referencedRelation: "rewards"
      referencedColumns: ["id"]
    }
                  ]
                },"rewards": {
                  Row: {
                    "archived_at": string | null,"cost": number,"created_at": string,"created_by": string | null,"household_id": string,"id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"cost": number,"created_at"?: string,"created_by"?: string | null,"household_id": string,"id"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"cost"?: number,"created_at"?: string,"created_by"?: string | null,"household_id"?: string,"id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rewards_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"shopping_items": {
                  Row: {
                    "category": string | null,"created_at": string,"created_by": string | null,"done_at": string | null,"done_by": string | null,"household_id": string,"id": string,"is_done": boolean,"list_id": string,"name": string,"note": string | null,"quantity": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string | null,"created_at"?: string,"created_by"?: string | null,"done_at"?: string | null,"done_by"?: string | null,"household_id": string,"id"?: string,"is_done"?: boolean,"list_id": string,"name": string,"note"?: string | null,"quantity"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string | null,"created_at"?: string,"created_by"?: string | null,"done_at"?: string | null,"done_by"?: string | null,"household_id"?: string,"id"?: string,"is_done"?: boolean,"list_id"?: string,"name"?: string,"note"?: string | null,"quantity"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shopping_items_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shopping_items_list_id_fkey"
      columns: ["list_id"]
isOneToOne: false
      referencedRelation: "shopping_lists"
      referencedColumns: ["id"]
    }
                  ]
                },"shopping_lists": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string | null,"household_id": string,"id": string,"kind": Database["public"]['Enums']["list_kind"],"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"household_id": string,"id"?: string,"kind"?: Database["public"]['Enums']["list_kind"],"name": string,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"household_id"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["list_kind"],"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shopping_lists_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"tasks": {
                  Row: {
                    "assignee_id": string | null,"category": string | null,"completed_at": string | null,"completed_by": string | null,"created_at": string,"created_by": string | null,"description": string | null,"due_at": string | null,"event_id": string | null,"household_id": string,"id": string,"points": number,"priority": Database["public"]['Enums']["task_priority"],"recurrence": Database["public"]['Enums']["recurrence_rule"],"status": Database["public"]['Enums']["task_status"],"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_id"?: string | null,"category"?: string | null,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"due_at"?: string | null,"event_id"?: string | null,"household_id": string,"id"?: string,"points"?: number,"priority"?: Database["public"]['Enums']["task_priority"],"recurrence"?: Database["public"]['Enums']["recurrence_rule"],"status"?: Database["public"]['Enums']["task_status"],"title": string,"updated_at"?: string
                  }
                  Update: {
                    "assignee_id"?: string | null,"category"?: string | null,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"due_at"?: string | null,"event_id"?: string | null,"household_id"?: string,"id"?: string,"points"?: number,"priority"?: Database["public"]['Enums']["task_priority"],"recurrence"?: Database["public"]['Enums']["recurrence_rule"],"status"?: Database["public"]['Enums']["task_status"],"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tasks_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"user_keys": {
                  Row: {
                    "backup": string | null,"public_key": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "backup"?: string | null,"public_key": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "backup"?: string | null,"public_key"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_code": string,"p_title"?: string }; Returns: string
                           },
"claim_reward":
{ Args: { "p_reward": string }; Returns: string
                           },
"create_household":
{ Args: { "p_kind"?: Database["public"]['Enums']["household_kind"],"p_name": string,"p_timezone"?: string,"p_title"?: string }; Returns: string
                           },
"create_invitation":
{ Args: { "p_email"?: string,"p_household": string,"p_role": Database["public"]['Enums']["household_role"] }; Returns: {
              "code": string,"expires_at": string,"invitation_id": string
            }[]
                           },
"delete_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"export_my_data":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"give_points":
{ Args: { "p_amount": number,"p_household": string,"p_note"?: string,"p_user": string }; Returns: undefined
                           },
"household_conversation":
{ Args: { "p_household": string }; Returns: string
                           },
"household_dashboard":
{ Args: { "p_household": string }; Returns: Json
                           },
"mark_conversation_read":
{ Args: { "p_conversation": string }; Returns: undefined
                           },
"members_missing_key":
{ Args: { "p_household": string }; Returns: {
              "public_key": string,"user_id": string,"version": number
            }[]
                           },
"my_chat_media_paths":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"my_key_backup":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"my_leftover_files":
{ Args: Record<PropertyKey, never>; Returns: {
              "bucket": string,"name": string
            }[]
                           },
"my_memory_photo_paths":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"point_balances":
{ Args: { "p_household": string }; Returns: {
              "balance": number,"earned": number,"user_id": string,"waiting": number
            }[]
                           },
"preview_invitation":
{ Args: { "p_code": string }; Returns: {
              "expires_at": string,"household_name": string,"role": Database["public"]['Enums']["household_role"]
            }[]
                           },
"register_push_token":
{ Args: { "p_platform": string,"p_token": string }; Returns: undefined
                           },
"remove_member":
{ Args: { "p_household": string,"p_user": string }; Returns: undefined
                           },
"review_chore":
{ Args: { "p_approve": boolean,"p_entry": number }; Returns: undefined
                           },
"set_food_rules":
{ Args: { "p_household": string,"p_sealed": string }; Returns: undefined
                           },
"settle_claim":
{ Args: { "p_action": string,"p_claim": string }; Returns: undefined
                           },
"settle_meal_vote":
{ Args: { "p_option": string,"p_pick"?: boolean }; Returns: string
                           },
"start_direct_conversation":
{ Args: { "p_household": string,"p_other": string }; Returns: string
                           },
"transfer_ownership":
{ Args: { "p_household": string,"p_new_owner": string }; Returns: undefined
                           },
"update_member":
{ Args: { "p_household": string,"p_role"?: Database["public"]['Enums']["household_role"],"p_title"?: string,"p_user": string }; Returns: undefined
                           }
          }
          Enums: {
            "claim_status": "pending"|"given"|"declined"|"cancelled","conversation_kind": "household"|"direct","event_category": "general"|"birthday"|"appointment"|"school"|"work"|"social"|"travel"|"holiday","household_kind": "family"|"couple"|"single_parent"|"multi_generational"|"shared_home","household_role": "owner"|"admin"|"adult"|"teen"|"child"|"helper","library_kind": "note"|"link"|"contact"|"document"|"photo"|"pdf","list_kind": "grocery"|"household"|"custom","point_kind": "chore"|"bonus"|"reward","recurrence_rule": "none"|"daily"|"weekly"|"monthly"|"yearly","reminder_scope": "personal"|"household","task_priority": "low"|"normal"|"high"|"urgent","task_status": "open"|"done"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "claim_status": ["pending", "given", "declined", "cancelled"],"conversation_kind": ["household", "direct"],"event_category": ["general", "birthday", "appointment", "school", "work", "social", "travel", "holiday"],"household_kind": ["family", "couple", "single_parent", "multi_generational", "shared_home"],"household_role": ["owner", "admin", "adult", "teen", "child", "helper"],"library_kind": ["note", "link", "contact", "document", "photo", "pdf"],"list_kind": ["grocery", "household", "custom"],"point_kind": ["chore", "bonus", "reward"],"recurrence_rule": ["none", "daily", "weekly", "monthly", "yearly"],"reminder_scope": ["personal", "household"],"task_priority": ["low", "normal", "high", "urgent"],"task_status": ["open", "done"]
          }
        }
} as const
