CREATE TRIGGER auth_account_cleanup AFTER DELETE ON auth_user BEGIN
  UPDATE orders SET status='cancelled' WHERE user_id='auth_'||OLD.id AND status='reserved';
  DELETE FROM notifications WHERE user_id='auth_'||OLD.id;
  DELETE FROM notification_preferences WHERE user_id='auth_'||OLD.id;
  DELETE FROM push_devices WHERE user_id='auth_'||OLD.id;
  DELETE FROM customer_reports WHERE user_id='auth_'||OLD.id;
  DELETE FROM merchant_memberships WHERE user_id='auth_'||OLD.id;
  DELETE FROM merchant_applications WHERE user_id='auth_'||OLD.id;
END;
