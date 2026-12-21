<?php
declare(strict_types=1);
namespace MauticPlugin\ApplyStopBundle\EventListener;
use Doctrine\DBAL\Connection;
use Mautic\EmailBundle\Mailer\Message\MauticMessage;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\Event\MessageEvent;
use Symfony\Component\Mime\Address;

final class StopSubscriber implements EventSubscriberInterface
{
    public function __construct(private readonly Connection $connection) {}
    public static function getSubscribedEvents(): array { return [MessageEvent::class=>['beforeDelivery',1000], \Mautic\EmailBundle\EmailEvents::EMAIL_PRE_FETCH=>['preserveReplyUnreadStatus',-100]]; }
    public function preserveReplyUnreadStatus(\Mautic\EmailBundle\Event\ParseEmailEvent $event): void
    {
        // Run after the native reply subscriber; keep its UID range and leave inbox mail unread.
        $criteria=$event->getCriteriaRequests()['EmailBundle_replies'] ?? \Mautic\EmailBundle\MonitoredEmail\Mailbox::CRITERIA_UNSEEN;
        $event->setCriteriaRequest('EmailBundle','replies',$criteria,false);
    }
    public function beforeDelivery(MessageEvent $event): void
    {
        $message=$event->getMessage();
        if (!$message instanceof MauticMessage) return;
        $blocked=[];
        foreach ($message->getMetadata() as $address=>$metadata) {
            $emailId=(int)($metadata['emailId']??0);
            $field=in_array($emailId,[25,26,27],true)?'apply_followup_passed_at':'apply_started_at';
            if (!in_array($emailId,[1,2,3,4,5,6,7,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,29,30,31,32,33,34],true)) continue;
            $contactId=(int)($metadata['leadId']??0);
            if (!$contactId) continue; // Internal/test messages have no campaign contact.
            // Fresh read, including after a message has waited in the asynchronous queue.
            // Let DB exceptions fail delivery for retry; never silently send on lookup failure.
            $started=$this->connection->fetchOne('SELECT '.$field.' FROM '.MAUTIC_TABLE_PREFIX.'leads WHERE id = ?',[$contactId]);
            if ($started) $blocked[strtolower($address)]=true;
        }
        if (!$blocked) return;
        $keep=static fn(Address $address): bool=>!isset($blocked[strtolower($address->getAddress())]);
        $recipients=array_values(array_filter($event->getEnvelope()->getRecipients(),$keep));
        if (!$recipients) { $event->reject(); return; }
        // Tokenized transports may batch contacts; preserve the unblocked recipients.
        $message->to(...array_values(array_filter($message->getTo(),$keep)));
        $message->cc(...array_values(array_filter($message->getCc(),$keep)));
        $message->bcc(...array_values(array_filter($message->getBcc(),$keep)));
        $metadata=$message->getMetadata();$message->clearMetadata();
        foreach ($metadata as $address=>$data) if (!isset($blocked[strtolower($address)])) $message->addMetadata($address,$data);
        $event->setEnvelope(new Envelope($event->getEnvelope()->getSender(),$recipients));
    }
}
